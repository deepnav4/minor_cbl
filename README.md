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

### Google sign-in
Every page needs sign-in. The first sign-in creates the account. There is no database yet: subjects and reports stay in the browser, separately for each account.

1. In https://console.cloud.google.com/auth/clients create an OAuth client of type **Web application**.
2. Add these **Authorized redirect URIs**:
   - `http://localhost:3000/api/auth/callback/google`
   - `https://<your-app>.vercel.app/api/auth/callback/google`
3. Put the client ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, set `NEXTAUTH_SECRET`, and restart `npm run dev`.
4. While the consent screen is in "Testing", only the test users you list can sign in. Publish the app to let anyone in.

## Deploy on Vercel
One project covers everything: the web app serves the api at `/api`.

1. Import the GitHub repository at https://vercel.com/new and set **Root Directory** to `apps/web`.
2. Add the environment variables: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_SECRET`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`. Leave out `NEXT_PUBLIC_API_URL` (no longer used).
3. Deploy, then add the site's address to the Google redirect URIs (step 2 above).

Google sign-in works only on addresses listed there, so not on Vercel's preview links.
