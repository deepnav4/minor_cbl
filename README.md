# StudySense (minor project)

Minor project — Turborepo monorepo.

```
minor/
├── apps/
│   ├── web/              # Next.js 16 (port 3000)
│   └── api/              # Express 5 (port 4000)
├── packages/
│   ├── pdf-client/       # client for the structured-pdf-data microservice
│   └── config/           # shared config
├── context/              # project memory — read this first to recover context
├── utils/
│   ├── project-report.tex
│   └── presentation.pptx
├── package.json
└── turbo.json
```

External microservice: **structured-pdf-data** — https://nvdp4-structured-pdf-data.hf.space
(details in `context/structured-pdf-data.md`).

## Getting started
```bash
npm install
cp .env.example .env
npm run dev
```

### Free AI keys
Add at least one key to `.env`, then restart `npm run dev`. The api tries them in order and moves to the next when one is busy or out of quota.

1. **Gemini** (`GEMINI_API_KEY`): https://aistudio.google.com/apikey
2. **Groq** (`GROQ_API_KEY`): https://console.groq.com/keys
3. **OpenRouter** (`OPENROUTER_API_KEY`): https://openrouter.ai/settings/keys, 50 free requests a day

Free services may use what you send to improve their products, so don't upload anything private.
If no photo-reading model is available, syllabus photos are read on this computer (Tesseract) and only the text is sent.
Paid models are never used unless `LLM_ALLOW_PAID=true`.
