// Runs the api on its own, without sign-in, for local testing. The web app uses app.ts directly.
import cors from "cors";
import express from "express";
import { app } from "./app";

const port = Number(process.env.PORT ?? 4000);

express()
  .use(cors())
  .use(app)
  .listen(port, "127.0.0.1", () => {
    console.log(`api listening on http://localhost:${port}`);
  });
