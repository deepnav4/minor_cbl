// One place that talks to AI models. Free services are tried in order (all speak the OpenAI chat format);
// when one is out of quota, down, or gives an unusable reply, the next one is used.
// Paid models are only used when LLM_ALLOW_PAID=true.

type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export type Message = { role: "system" | "user" | "assistant"; content: string | Part[] };

interface Model {
  service: "Gemini" | "Groq" | "OpenRouter";
  id: string;
  url: string;
  key: string;
  /** Most images accepted in one request; 0 = text only. */
  images: number;
  /** Added to max_tokens for models that think before answering, so the thinking doesn't eat the reply. */
  thinkingTokens: number;
  /** Extra request fields. */
  extra: Record<string, unknown>;
}

const TIMEOUT_MS = 120_000;
/** For someone waiting in a chat: give up on a stuck model early and ask the next one. */
const FAST_TIMEOUT_MS = 20_000;
/** If every service is only briefly busy (per-minute limits), wait for one instead of failing. */
const MAX_WAIT_MS = 65_000;

const list = (value: string | undefined, fallback: string[]) => {
  const items = (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return items.length ? items : fallback;
};

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
/** Free OpenRouter models that also read images. Others are used for text only. */
const READS_IMAGES = /gemma-4|nemotron-3\.5-super-vl|particle-1|openrouter\/free/;

function models(): Model[] {
  const { GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY } = process.env;
  const out: Model[] = [];
  if (GEMINI_API_KEY) {
    for (const id of list(process.env.GEMINI_MODELS, ["gemini-3.5-flash-lite"])) {
      out.push({
        service: "Gemini",
        id,
        url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        key: GEMINI_API_KEY,
        images: 6,
        thinkingTokens: 4000,
        extra: { reasoning_effort: "low" },
      });
    }
  }
  if (GROQ_API_KEY) {
    for (const id of list(process.env.GROQ_MODELS, ["qwen/qwen3.8-27b", "openai/gpt-oss-120b"])) {
      const qwen = id.startsWith("qwen/");
      out.push({
        service: "Groq",
        id,
        url: "https://api.groq.com/openai/v1/chat/completions",
        key: GROQ_API_KEY,
        images: qwen ? 3 : 0,
        thinkingTokens: 0, // the free plan allows 8K tokens a minute, so keep requests small
        extra: { reasoning_effort: qwen ? "none" : "low" },
      });
    }
  }
  if (OPENROUTER_API_KEY) {
    const free = list(process.env.OPENROUTER_FREE_MODELS, [
      // Best first, from a comparison on real notes and quizzes (2026-12-23). The Gemma ones are often busy.
      "nvidia/nemotron-3.5-super-vl:free",
      "z-ai/glm-5.3:free",
      "google/gemma-4-31b-it:free",
      "google/gemma-4-26b-a4b-it:free",
      "openrouter/free",
    ]).filter((id) => id.endsWith(":free") || id === "openrouter/free");
    const paid = process.env.LLM_ALLOW_PAID === "true" ? [process.env.OPENROUTER_MODEL || "anthropic/claude-haiku-5.5"] : [];
    for (const id of [...free, ...paid]) {
      const isPaid = paid.includes(id);
      out.push({
        service: "OpenRouter",
        id,
        url: OPENROUTER_URL,
        key: OPENROUTER_API_KEY,
        images: isPaid || READS_IMAGES.test(id) ? 6 : 0,
        thinkingTokens: isPaid ? 0 : 4000,
        // Some models can't switch thinking off and reject the request; those think as little as possible.
        extra: { reasoning: /glm-|gpt-oss/.test(id) ? { effort: "low" } : { enabled: false } },
      });
    }
  }
  return out;
}

/** Model or service → time it can be used again. */
const restingUntil = new Map<string, number>();
const nameOf = (m: Model) => `${m.service} ${m.id}`;
const readyAt = (m: Model) => Math.max(restingUntil.get(nameOf(m)) ?? 0, restingUntil.get(m.service) ?? 0);

class ModelError extends Error {}

interface Options {
  json?: boolean;
  maxTokens?: number;
  /** false = fail at once when everything is busy, because the caller has another way. */
  wait?: boolean;
  /** Someone is waiting for a short answer: ask Groq, the quickest service, first and don't wait long for any model. */
  fast?: boolean;
  /**
   * Streams the reply: called with all the text so far each time more arrives.
   * If a model fails halfway, the next one starts again, so the text can also start over.
   */
  onText?: (soFar: string) => void;
  /** Stops the request, e.g. when the student closed the page. */
  signal?: AbortSignal;
}

const withoutThinking = (text: string) => text.replace(/^\s*<think>[\s\S]*?(<\/think>|$)/, "").trimStart();

interface Chunk {
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
  error?: { message?: string };
}

/** Reads a streamed reply ("data: {json}" lines). */
async function readStream(res: Response, onText: (soFar: string) => void, onActivity: () => void): Promise<{ text: string; finish?: string; error?: string }> {
  let text = "";
  let finish: string | undefined;
  let error: string | undefined;
  let rest = "";
  const line = (raw: string) => {
    const data = raw.startsWith("data:") ? raw.slice(5).trim() : "";
    if (!data || data === "[DONE]") return;
    const chunk = JSON.parse(data) as Chunk;
    if (chunk.error) error = chunk.error.message ?? "the reply stopped halfway";
    const choice = chunk.choices?.[0];
    if (choice?.finish_reason) finish = choice.finish_reason;
    if (!choice?.delta?.content) return;
    text += choice.delta.content;
    const visible = withoutThinking(text);
    if (visible) onText(visible);
  };
  const decoder = new TextDecoder();
  for await (const bytes of res.body!) {
    onActivity();
    rest += decoder.decode(bytes, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop()!;
    lines.forEach(line);
  }
  line(rest);
  return { text, finish, error };
}

async function ask(m: Model, messages: Message[], opts: Options): Promise<string> {
  // Streaming: the limit is on silence, so a long answer that keeps coming is fine.
  const timeout = new AbortController();
  const limit = opts.fast ? FAST_TIMEOUT_MS : TIMEOUT_MS;
  const expire = () => timeout.abort(new DOMException("timed out", "TimeoutError"));
  let timer = setTimeout(expire, limit);
  const onActivity = () => {
    clearTimeout(timer);
    timer = setTimeout(expire, limit);
  };
  try {
    return await request(m, messages, opts, opts.signal ? AbortSignal.any([timeout.signal, opts.signal]) : timeout.signal, onActivity);
  } finally {
    clearTimeout(timer);
  }
}

async function request(m: Model, messages: Message[], opts: Options, signal: AbortSignal, onActivity: () => void): Promise<string> {
  const res = await fetch(m.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${m.key}`, "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model: m.id,
      temperature: opts.json ? 0 : 0.4,
      max_tokens: (opts.maxTokens ?? 4000) + m.thinkingTokens,
      ...m.extra,
      ...(opts.onText ? { stream: true } : {}),
      messages,
    }),
  });
  if (!res.ok) {
    const body = (await res.text()).slice(0, 500);
    if (res.status === 429) {
      const seconds = Number(res.headers.get("retry-after"));
      const daily = /per[- ]day|daily|PerDay|\bRPD\b|\bTPD\b/i.test(body);
      // OpenRouter's daily limit covers all its free models together; other limits belong to one model.
      const scope = daily && m.service === "OpenRouter" ? m.service : nameOf(m);
      restingUntil.set(scope, Date.now() + (seconds > 0 ? seconds * 1000 : daily ? 3_600_000 : 60_000));
      throw new ModelError(daily ? "daily free limit reached" : "busy, too many requests");
    }
    if (res.status === 401 || res.status === 403) {
      restingUntil.set(m.service, Date.now() + 60_000);
      throw new ModelError("the API key was rejected");
    }
    if (/reasoning is mandatory/i.test(body) && !("effort" in ((m.extra.reasoning as object) ?? {}))) {
      return ask({ ...m, extra: { ...m.extra, reasoning: { effort: "low" } } }, messages, opts);
    }
    // Model withdrawn, or the account can't use it: no point asking again soon.
    if (res.status === 402 || res.status === 404) restingUntil.set(nameOf(m), Date.now() + 3_600_000);
    throw new ModelError(`error ${res.status}: ${body.slice(0, 160)}`);
  }
  if (opts.onText) {
    const reply = await readStream(res, opts.onText, onActivity);
    const text = withoutThinking(reply.text).trim();
    if (reply.error) throw new ModelError(reply.error);
    if (!text) throw new ModelError("empty reply");
    if (reply.finish === "length") throw new ModelError("the reply was cut off");
    return text;
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string | null }; finish_reason?: string }[]; error?: { message?: string } };
  const choice = data.choices?.[0];
  const text = withoutThinking(choice?.message?.content ?? "").trim();
  if (!text) throw new ModelError(data.error?.message ?? "empty reply");
  if (choice?.finish_reason === "length") throw new ModelError("the reply was cut off");
  return text;
}

/**
 * Asks the first available model and returns read(reply). If `read` throws (broken JSON, missing parts),
 * that reply is dropped and the next model is tried.
 */
export async function chat<T>(
  messages: Message[],
  opts: Options,
  read: (text: string) => T,
): Promise<T> {
  const images = messages.reduce((n, m) => n + (Array.isArray(m.content) ? m.content.filter((p) => p.type === "image_url").length : 0), 0);
  const usable = models().filter((m) => m.images >= images);
  if (opts.fast) usable.sort((a, b) => Number(b.service === "Groq") - Number(a.service === "Groq"));
  if (!usable.length) {
    throw new Error("No AI service is set up. Add a free GEMINI_API_KEY, GROQ_API_KEY or OPENROUTER_API_KEY to .env (see README).");
  }

  /** Refused requests count towards OpenRouter's daily limit too, so a busy model gets one second chance, not many. */
  const attempts = new Map<Model, number>();
  const tried = new Set<Model>();
  const problems: string[] = [];
  const deadline = Date.now() + (opts.wait === false ? 0 : MAX_WAIT_MS);
  for (;;) {
    for (const m of usable) {
      if (tried.has(m) || readyAt(m) > Date.now()) continue;
      const started = Date.now();
      try {
        const result = read(await ask(m, messages, opts));
        console.log(`[llm] ${nameOf(m)} answered in ${((Date.now() - started) / 1000).toFixed(1)}s`);
        return result;
      } catch (err) {
        if (opts.signal?.aborted) throw err;
        const why = err instanceof Error ? (err.name === "TimeoutError" ? "took too long" : err.message) : String(err);
        console.warn(`[llm] ${nameOf(m)}: ${why}`);
        problems.push(`${nameOf(m)}: ${why}`);
        // A busy model may be asked again after its rest; one that failed for another reason may not.
        attempts.set(m, (attempts.get(m) ?? 0) + 1);
        if (readyAt(m) <= Date.now() || attempts.get(m)! >= 2) tried.add(m);
      }
    }
    const next = Math.min(...usable.filter((m) => !tried.has(m)).map(readyAt));
    if (!(next <= deadline)) break;
    await new Promise((r) => setTimeout(r, Math.max(250, next - Date.now())));
    opts.signal?.throwIfAborted();
  }
  const limited = usable.some((m) => readyAt(m) > Date.now());
  throw new Error(
    limited
      ? "The free AI limits are used up for now. Try again later, or add another free key to .env (see README)."
      : `No AI model could do this right now. ${problems.at(-1) ?? ""}`.trim(),
  );
}

/** Pulls the JSON object out of a reply, even if the model wrapped it in ```json fences. */
export function parseJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("model reply had no JSON object");
  return JSON.parse(text.slice(start, end + 1));
}
