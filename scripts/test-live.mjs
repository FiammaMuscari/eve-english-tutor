// Runs the browser tests against the deployed app (or the URL you pass), with the real server.
//   npm run test:live                      → https://eve-english-tutor.vercel.app
//   npm run test:live -- https://… --project=iphone
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const url = args[0]?.startsWith("http") ? args.shift() : "https://eve-english-tutor.vercel.app";
const { status } = spawnSync("npx", ["playwright", "test", ...args], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, E2E_BASE_URL: url },
});
process.exit(status ?? 1);
