// Serves apps/api (Express) from the web app, so everything deploys as one Vercel project.
// In pages/ rather than app/ because Express needs Node's own request and response objects.
import { app } from "api";
import express from "express";
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const server = express().use("/api", app);

export const config = {
  api: { bodyParser: false, externalResolver: true },
  maxDuration: 300, // seconds; a busy AI service can take a while
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // Signed-in users only: every call uses up the free AI limits.
  if (!(await getServerSession(req, res, authOptions))) {
    res.status(401).json({ error: "please sign in again" });
    return;
  }
  server(req as unknown as express.Request, res as unknown as express.Response);
}
