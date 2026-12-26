# Handoff: current state (last updated 2026-12-26)

Start here. This file plus the rest of `context/` is everything needed to continue; old chats may be deleted.

## Where things stand
The whole student flow works end to end: **syllabus photo → topic tree → AI study notes (with diagrams, charts and an AI tutor) → timed quiz → detailed report → next quiz aimed at weak topics.** AI runs on free online services. Google sign-in is required; all data is still in the browser, per account (no database).

⚠️ **The 2026-12-26 work (Google sign-in, Vercel setup) is not committed or deployed yet.** Last commit: `33d129b`. Still needed from the user: a Google OAuth client and a Vercel login. Steps are in the root `README.md`.

| Thing | Where | State |
|---|---|---|
| Monorepo | `~/Desktop/minor` | Turborepo + npm workspaces; git, GitHub remote `deepnav4/minor_cbl` |
| Web app | `apps/web` | Next.js 16. Subjects are created through the api; there is no demo data (removed 2026-12-26). Everything is saved in localStorage |
| API | `apps/api` | Express 5: `/syllabus/image`, `/study/topic`, `/study/ask` (streamed), `/quiz/generate`, `/health`, plus the unused `/pdf/*` proxy |
| PDF client + microservice | `packages/pdf-client`, `~/Desktop/structured-pdf-data` | Working and live, but not connected to the app yet (see `structured-pdf-data.md`) |
| Report | `utils/project-report.tex` | Full draft, NIT Jalandhar format. **Never compiled** (no LaTeX on this Mac; use Overleaf with `utils/assets/nitj-logo.png`). Describes an older version of the app, see below |
| Deck | `utils/presentation.pptx` | 17 slides, built by `utils/build_presentation.py`. App screenshots are of the old design |
| Format references | `example_docs/` | NIT Jalandhar report PDF + "Fine-Grained Hate Speech" pptx |

**Run it:** `npm run dev` from the repo root → http://localhost:3000. Keys are in the root `.env` (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, all set); restart after changing it. Never print or commit keys.

## Remaining work, in suggested order
1. **Go live:** Google OAuth client → keys in `.env` and Vercel → commit → deploy → add the live address to the Google redirect URIs → test a real sign-in.
2. **Iterative RAG** (the project's title feature, only partly there): past reports decide *which topics* get questions (`topicStandings` + `allocateQuestions` in `lib/cbl.ts`), but the question writer never sees the student's past mistakes. Send wrong and misinformed answers from earlier reports to `/quiz/generate` and have it target them.
3. **Tutor questions as a weak-topic signal:** topics the student asks about most get more quiz questions. Suggested to the user, not answered yet.
4. **PDF upload:** the tab exists but creates a subject with no topics. Plan: PDF → the same `SyllabusTree`.
5. **Database:** login exists (Google), but data doesn't follow the account to other devices. Postgres + Prisma; replace `lib/store.ts` with api calls. Until then, clearing browser data deletes everything.
6. **Report (.tex):** compile in Overleaf; replace the "overall time limit" text (around line 755) with per-question timers; add diagrams/charts, the AI tutor and the free AI services. Ask the user: remove "November 2026" from the title page? Add the Amplifire and "why CBL" material?
7. **Deck:** retake screenshots (`utils/capture_screens.sh`) and rebuild.
8. **Automated tests:** none exist. Start with `lib/cbl.ts`.
9. **Pilot study** to calibrate the timing-based confidence values with real students.

**Not tested yet:** a full AI-written quiz taken in the browser, dropping a file onto the upload box, "Rewrite all" notes, a full "Let me teach it" chat, a real phone, Groq photo reading.

## Update 2026-12-17: syllabus image → tree (built)
- `apps/api/src/syllabus.ts` + `POST /syllabus/image` `{images: [data URLs, 1–6]}` → `SyllabusTree` `{subject, units[{title, topics[{title, subtopics[]}]}]}`. Calls the AI through `llm.ts`; `normalize()` drops empty/duplicate nodes.
- Web: `lib/api.ts` (downscales photos to ≤2000px JPEG, posts to `NEXT_PUBLIC_API_URL`, default `http://localhost:4000`); `/subjects/new` image tab accepts several photos, shows "Reading syllabus…" and errors; the subject stores `syllabus` + flat `topics`; the subject page shows a "Syllabus" card.
- Tested end to end on 2026-12-17 with a 4-unit OS syllabus image: 22 topics, ~5.5 s, course code/credits/textbooks ignored.
- The prompt makes each topic stand alone ("prevention" → "Deadlock prevention"), and `normalize()` capitalises the first letter of each topic.
- `.claude/launch.json` now has `api` (port 4000) next to `web`.
- Subject page redesigned (2026-12-17): compact header, one stat strip, then two panes that fit the viewport without page scroll: **Syllabus tree (left, collapsible units)** | **Topic rankings (right)**, each scrolling inside. Charts/reports sit below. Buttons are "Study" (was "Just study") and are disabled with a hint until content exists.
- **Study material + quiz generation (built 2026-12-17):**
  - api: `src/llm.ts` (all AI calls, see "free AI services"), `src/study.ts`: `POST /study/topic` → `{markdown}` (~700 words, ~10 s), `POST /quiz/generate` `{subject, topics:[{id,name,subtopics,count,notes?}]}` → `{questions}` (max 30).
  - web: `lib/generate.ts` (`ensureMaterial`, `syllabusTopics`, `needsMaterial`), `components/generation-runner.tsx`, `store.updateSubject/getSubject/setGenerating` (`state.generating` is in-memory only).
  - Subject page: live "Writing study material · x of y" strip with %, the topics being written, failed count + Retry; syllabus topics show ✓ / writing… / queued and link to `study?topic=<id>`. Study unlocks with the first page; the quiz is available as soon as topics exist.
  - Quiz page: count slider → "Generate N questions" → "Start quiz in full screen" (two clicks because fullscreen needs a fresh click). Generated questions are appended to `subject.questions` so reports can show them.
  - Tested end to end on a 22-topic OS syllabus: all pages generated, 5-question diagnostic generated (spread over 4 units), report and rankings updated.
  - Known: a fetch that dies mid-request (tab closed, api down) marks that topic failed; press Retry.
- **Delete subject (2026-12-18):** "Delete" button on the subject page → confirm dialog listing what goes (syllabus tree/topics, study pages + progress, questions, quiz reports). `store.deleteSubject()` cascades: removes the subject (which holds syllabus, pages, questions), its reports and `studied[id]`, and clears `generating[id]`; running generation stops because workers re-check the subject before each topic. Demo (seed) subjects are hidden through `Saved.removed`; "Reset demo" on /about brings them back. Tested in the browser (cancel keeps everything; delete clears storage and returns to the dashboard).

## Update 2026-12-23: UI cleanup (look only; scoring, storage and API unchanged)
- Style rules: warm off-white background, white cards with hairline borders and no shadows, one deep-teal accent (`#1f6f6a`), semibold (600) headings. Quadrant colours only carry meaning: status labels are a small coloured dot + plain text, not filled pills. All tokens are at the top of `app/globals.css`.
- Shared pieces in `components/ui.tsx`: `StatStrip`/`Stat` (one card, not four), `Meter` (bar + %), `QuadrantMatrix` (counts optional). `components/nav.tsx` marks the current page.
- Dashboard: the CBL explainer card is gone; the reports table links to /about instead. Has an empty state with no subjects.
- Add subject: **syllabus photo is now the default** (PDF doesn't work yet and says so); the upload box accepts drag and drop.
- Study: a contents list on the left replaces the numbered page buttons.
- Quiz intro: the start button sits above the marking table.
- Report rows are real links covering the whole row (keyboard accessible).
- The deck's app screenshots (`utils/assets/screens`) still show the old look; refresh with `utils/capture_screens.sh`, then rebuild the deck.

## Update 2026-12-23 (later): per-question timers, slider, detailed report, name detection
- **Per-question timer:** `timeLimitFor()` in `lib/cbl.ts` = 2 × ideal time × max(1, personal pace), rounded up to 5 s, minimum 20 s. At zero the picked answer (if any) is kept and the quiz moves on. There is no shared quiz timer any more. Each `Response` stores `limitSec` and `timedOut` (both optional: older saved reports lack them). Confidence and marks formulas are unchanged.
- **Question count slider:** `components/count-slider.tsx`, 1 to 30 (api limit), at most 10 per topic; demo subjects stop at their bank size. The api trims extra questions the model writes, so the count is never exceeded (it can still fall short).
- **Report:** `lib/insights.ts` works out the written summary, change since last quiz, next steps with links to notes, timing facts, per-topic change and results by question type. No LLM call. Question review shows time taken / allowed / ideal and has All / Wrong / Over ideal time filters.
- **Subject name detection:** choosing photos on /subjects/new reads the syllabus straight away; the name field shimmers, then fills in. A name the user typed is never overwritten. The same result is used on Create, so there is still only one LLM call per upload (choosing different photos reads again).

## Update 2026-12-23 (third): diagrams and charts in study notes
- Notes are still markdown. Two special code blocks become figures (`components/markdown.tsx`): **`mermaid`** (flowchart, sequence, state, class, ER, Gantt, mindmap) and **`chart`** (JSON: bar, hbar, stacked, line, area, pie, donut, radar, scatter).
- `components/mermaid-diagram.tsx`: the `mermaid` npm package, downloaded only when a page has a diagram, strict security mode. If a diagram fails to parse it retries with the labels quoted; if that fails it shows a small "couldn't be drawn" box and the rest of the page is fine. **Gantt gotcha:** with `dateFormat X` Mermaid reads starts as ms and ends as seconds, so `fixGanttUnits` converts both to ms.
- `lib/chart-spec.ts` validates the JSON; `components/study-chart.tsx` draws it with recharts. Each chart has a "Show data" table. The 5 chart colours passed a colour-blind and contrast check on white; re-check before changing them.
- api `study.ts`: the prompt asks for 2–4 visuals per page, at least one chart when the topic has numbers, and forbids invented measurements. `max_tokens` for pages is **4000**. Diagram source is stripped from the notes excerpt sent to the quiz writer.
- Older AI pages without visuals show "Rewrite this page" / "Rewrite all N" in the reader (`rewritePages` in `lib/generate.ts`); study progress is kept.
- All 14 demo pages (OS, DBMS) now have hand-written visuals; the example numbers were computed.

## Update 2026-12-23 (fourth): free AI services
- `apps/api/src/llm.ts` tries free services in order: Gemini → Groq → OpenRouter `:free` models, skipping any without a key. It moves on when one is busy, out of quota, too slow, or returns broken JSON/cut-off notes. Paid `OPENROUTER_MODEL` runs only with `LLM_ALLOW_PAID=true`. (OpenRouter reserves `max_tokens` up front, so paid use with a low balance fails with 402.)
- `chat(messages, opts, read)`: `read` parses and checks the reply; if it throws, the next model is tried.
- Syllabus photos: vision model first; if none is available, `tesseract.js` reads the text locally and a text model builds the tree. Weak on handwriting and blur.
- OpenRouter free = 50 requests/day (failed ones count), 20/min; 1,000/day after buying $10 credit once. Checked 2026-12-23: Nemotron 3.5 Super wrote good notes and quizzes; Gemma and GLM were busy; Nemotron image input was down (503).
- Gemini and Groq keys are set and tested (2026-12-23): Groq answers in ~1 s, Gemini 3.5 Flash-Lite in ~3 s and reads photos. `gemini-3.8-flash` hung for 50 s+, so it is not a default. Through the app: photo 2 s, notes 6 s. Groq `qwen3.8-27b` photo reading is untested (rate limited).

## Update 2026-12-23 (fifth): AI tutor in the notes
- Study page: **Ask AI** button opens a panel beside the notes (a bottom sheet up to 1080px). Starters: Explain it simply, Real-life example, Test me, Let me teach it. Selecting text in the notes shows Explain / Example / Ask….
- Web: `components/tutor.tsx` (`useTutor`, `TutorPanel`, `SelectionToolbar`). Chats are saved per page in the store (`chats[subjectId][pageId]`, last 40 messages) and deleted with the subject.
- Api: `POST /study/ask` `{subject, topic, notes, messages:[{role, text, quote?}]}` → streamed answer (`tutorReply` in `study.ts`). Sends the page (first 9,000 characters) and the last 9 messages. Uses `chat(..., {fast: true})`: Groq first, 20 s limit per model. One free request per question.
- **Streaming:** `/study/ask` sends one JSON object per line (`{add}`, `{text}` = replace all, `{done}`, `{error}`). `llm.ts` streams via `opts.onText`; the 20 s limit is on silence, and Stop or leaving the page cancels the model. In the web app `Answer` reveals text at a steady pace (at least 220 characters a second; change it there if the user finds it too fast) and `closed()` hides half-written diagrams.
- **Motion:** opening the panel only uses transform/opacity (`--glide` in globals.css), so the notes never re-wrap. The page card slides 280px left into the page list's place (over 1080px wide); below that the tutor is a bottom sheet. New questions glide to the top and the answer fills in below without scrolling.

## Update 2026-12-26: Google sign-in and Vercel setup
- `apps/web/lib/auth.ts` (NextAuth v4 options), `app/api/auth/[...nextauth]/route.ts`, `proxy.ts` (sends signed-out visitors to `/login`), `app/login/page.tsx`, `components/account.tsx` (name + Sign out, Google button).
- The api routes moved to `apps/api/src/app.ts`; `apps/web/pages/api/[...path].ts` serves them at `/api` and answers 401 without a session. `src/index.ts` is only the standalone server on port 4000 (localhost only).
- Store: `layout.tsx` puts the user id on `<html data-user>`; `lib/store.ts` uses key `studysense-v2:<id>`. Data from before accounts moves to the first account that signs in.
- Photos are shrunk to fit Vercel's 4.5 MB request limit (`toDataUrl` in `lib/api.ts`).
- `next.config.ts` lists the Tesseract files to deploy, since they are loaded at run time.
- **Demo data removed** (user request): `lib/mock.ts`, the "Reset demo data" button and `Saved.removed` are gone, so older notes here about demo subjects no longer apply. New accounts start empty. `utils/capture_screens.sh` relied on the demo subjects and on no sign-in, so it needs rework before the deck screenshots can be retaken.
- The user commits, pushes and deploys themselves.
- Tested on a production build with a made-up session: redirects, 401s, tutor streaming, quiz generation, data move, phone header. **Not tested:** a real Google sign-in, anything on Vercel, Tesseract on Vercel.

## Web app screens (apps/web/app)
- `/login`: Continue with Google; the only page open to signed-out visitors
- `/` main dashboard: stats, subject cards, proficiency-over-time chart, all eval reports
- `/subjects/new`: add subject (PDF or syllabus image). A photo is read at once and fills in the name; notes are then written topic by topic. PDF creates a subject with no topics
- `/subjects/[id]`: subject dashboard: rankings table (priority order), improvement chart, quadrant trend, reports, still-to-study list; `?thanks=<reportId>` banner
- `/subjects/[id]/study`: contents list + notes reader with diagrams, charts and the Ask AI tutor; marks pages studied
- `/subjects/[id]/quiz`: full-screen quiz, 1–30 questions, each with its own timer, **no confidence prompt**; tracks time and answer changes
- `/reports/[id]`: quadrant matrix, summary, time-vs-ideal chart, per-topic table, question review
- `/about`: "How it works" (CBL + timing formula + marks)
- Key code: `lib/cbl.ts` (all scoring/inference), `lib/store.ts` (data layer; localStorage key `studysense-v2`)

## Deck (utils/presentation.pptx) — current slide list
1 Title (NIT Jalandhar layout; heading **"Confidence-Based Adaptive Learning with Iterative RAG"**, no "StudySense", **no date**; Presented by 3 students; Under the supervision of Dr. Nisha Chaurasia, Department of Information Technology) ·
2 A score alone hides what a student knows (Student A 70% vs Student B 0%) · 3 Why do we need CBL (6 reasons) ·
4 Four knowledge quadrants · 5 Literature review · 6 Existing system: Amplifire · 7 StudySense vs Amplifire (table) ·
8 Problem statement and objectives · 9 System architecture · 10 Scoring and adaptive quizzes (marks table, **no formulas**) ·
11 PDF microservice · 12 Technology stack · 13 Prototype: dashboards · 14 Prototype: quiz and report ·
15 Conclusion · 16 References [1]–[11] · 17 Thank you (just "Thank you" + logo, **no "Questions?"**)

**User asked to remove:** the formula slide, the status/roadmap slide, the date on the front page, and "Questions?" on the last slide. Don't re-add them.

Tooling:
- Rebuild: `/Users/navdeep/Desktop/structured-pdf-data/.venv/bin/python utils/build_presentation.py` (that venv has python-pptx + Pillow)
- Preview without PowerPoint: `... python utils/preview_deck.py utils/presentation.pptx /tmp/deck` (PNG per slide + overflow warnings)
- Refresh app screenshots: `utils/capture_screens.sh` (stop `npm run dev` first)
- No PowerPoint/Keynote/LibreOffice on this Mac, so the deck has only been checked through previews

## Report (utils/project-report.tex)
- Title: "A Confidence-Based Adaptive Learning Platform with Iterative Retrieval-Augmented Generation" (no STUDYSENSE on the title page, declaration, certificate or PDF metadata; the body still calls the system StudySense)
- Supervisor: Dr. Nisha Chaurasia, Assistant Professor (designation taken from the example deck), Department of Information Technology
- Chapters: 1 Introduction · 2 Background & Literature Review · 3 Proposed System & Methodology (incl. §3.6.1 inferred-confidence equations 3.1–3.6) · 4 Implementation (+ Evaluation Plan, **no fabricated results**) · 5 Conclusion & Future Work · Bibliography
- **Still has "November 2026" on its title page.** The deck's date was removed; the user didn't say whether to remove it from the report (ask).
- **Not yet in the report:** the Amplifire comparison and the "why CBL" two-students example, which exist only in the deck (offered, not done).
- After the first Overleaf compile, check: TikZ figure spacing (Fig 3.1, iterative-RAG loop), the Turborepo URL (`turborepo.com/docs` vs `turbo.build`), the Express citation (OpenJS Foundation)

## How this user likes to work
- **Ask before building when there's any doubt** (said explicitly). Use quick multiple-choice questions.
- Prefers **simple, minimal, classic** design: no loud blue, no multi-colour themes. Applies to the deck and the app. Motion should be smooth, never jerky.
- Writes short, informal messages with typos; infer intent, confirm only real ambiguity.
- Wants AI to stay **free** and online (credits ran out before); no paid models without asking.
- Wants `context/` kept up to date so chats can be deleted.
