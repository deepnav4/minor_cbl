import type { NextConfig } from "next";
import { existsSync } from "node:fs";

// Local development keeps all keys in the repo's root .env; on Vercel they are project settings.
if (existsSync("../../.env")) process.loadEnvFile("../../.env");

const nextConfig: NextConfig = {
  transpilePackages: ["api", "@minor/pdf-client"],
  // Starts a worker from its own files, so it can't be bundled; the include makes sure they are deployed.
  serverExternalPackages: ["tesseract.js"],
  outputFileTracingIncludes: {
    "/api/*": ["tesseract.js/src/**", "tesseract.js-core/*", "bmp-js/**", "wasm-feature-detect/**", "zlibjs/**"].map(
      (files) => `../../node_modules/${files}`,
    ),
  },
};

export default nextConfig;
