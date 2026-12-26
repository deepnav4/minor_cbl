# api

Express 5 + TypeScript. The routes are in `src/app.ts`; the web app serves them at `/api`, behind sign-in.
`npm run dev` also runs them on their own at http://localhost:4000 (this computer only, no sign-in) for testing.

| Route | Description |
|---|---|
| `GET /health` | API health |
| `GET /pdf/health` | Health of the structured-pdf-data microservice |
| `GET /pdf/process?source=<pdf url>` | Proxies `/process-document` |

Reads `PORT` and `PDF_SERVICE_URL` from the root `.env`.
