import react from "@vitejs/plugin-react";
import { eveVite } from "eve/vite";
import { defineConfig } from "vite";

// The web app (web/) and the eve agent (agent/) share one origin:
// eveVite() starts `eve dev` and proxies /eve/v1/* to it.
export default defineConfig({
  plugins: [react(), eveVite()],
  // The Kokoro voice worker (web/kokoro.worker.ts) needs ES module output: it uses import.meta
  // and loads its model code lazily.
  worker: { format: "es" },
  // Cross-origin isolation lets the in-browser voice run multi-threaded WASM (several times
  // faster). Same headers as vercel.json, so preview behaves like production.
  preview: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "credentialless",
    },
  },
  server: {
    port: 5173,
    // Don't watch eve's sandbox cache, the learner data or the Python venv. On Windows the
    // watcher's file handles make eve's atomic renames in .eve/ fail with EPERM.
    watch: { ignored: ["**/.eve/**", "**/.data/**", "**/voice-server/**"] },
  },
});
