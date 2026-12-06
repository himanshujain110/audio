// Vercel build step: write config.js from the SERVER_URL env var.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const serverUrl = (process.env.SERVER_URL || "").trim().replace(/\/+$/, "");
if (!serverUrl) {
  console.error("SERVER_URL is not set — set it in Vercel to your Render URL.");
  process.exit(1);
}

const target = fileURLToPath(new URL("../config.js", import.meta.url));
writeFileSync(
  target,
  `window.APP_CONFIG = { SERVER_URL: ${JSON.stringify(serverUrl)} };\n`,
);
console.log(`config.js → SERVER_URL=${serverUrl}`);
