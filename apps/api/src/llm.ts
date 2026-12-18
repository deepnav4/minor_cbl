// One place that talks to OpenRouter (OpenAI-compatible chat completions).

type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export type Message = { role: "system" | "user"; content: string | Part[] };

export async function chat(messages: Message[], opts: { json?: boolean; maxTokens?: number } = {}): Promise<string> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is not set in .env");
  const model = process.env.OPENROUTER_MODEL || "anthropic/claude-haiku-5.5";

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "StudySense" },
    body: JSON.stringify({
      model,
      temperature: opts.json ? 0 : 0.4,
      max_tokens: opts.maxTokens ?? 4000,
      ...(opts.json ? { response_format: { type: "json_object" } } : {}),
      // Thinking tokens count against max_tokens and can use all of it, leaving an empty or cut-off reply.
      // These tasks (read a syllabus, write notes, write MCQs) don't need it.
      reasoning: { enabled: false },
      messages,
    }),
  });
  if (res.status === 402) {
    throw new Error("Your OpenRouter account is out of credits. Add credits at openrouter.ai/settings/credits, then try again.");
  }
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string }; finish_reason?: string }[] };
  const choice = data.choices?.[0];
  const text = choice?.message?.content ?? "";
  if (choice?.finish_reason === "length" && opts.json) {
    throw new Error("the model's reply was cut off before it finished; try fewer questions");
  }
  if (!text.trim()) throw new Error("model returned an empty reply");
  return text;
}

/** Pulls the JSON object out of a reply, even if the model wrapped it in ```json fences. */
export function parseJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("model reply had no JSON object");
  return JSON.parse(text.slice(start, end + 1));
}
