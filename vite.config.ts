import react from "@vitejs/plugin-react";
import { eveVite } from "eve/vite";
import { defineConfig } from "vite";

// The web app (web/) and the eve agent (agent/) share one origin:
// eveVite() starts `eve dev` and proxies /eve/v1/* to it.
export default defineConfig({
  plugins: [react(), eveVite()],
  server: { port: 5173 },
});
