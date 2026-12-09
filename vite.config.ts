import react from "@vitejs/plugin-react";
import { eveVite } from "eve/vite";
import { defineConfig } from "vite";

// The web app (web/) and the eve agent (agent/) share one origin:
// eveVite() starts `eve dev` and proxies /eve/v1/* to it.
export default defineConfig({
  plugins: [react(), eveVite()],
  build: {
    rollupOptions: {
      output: {
        // React and eve's client change far less often than the app: in their own file, a new
        // version of Flamingo downloads only its own code (~70 kB), not ~700 kB again.
        manualChunks(id) {
          if (/node_modules[\/](react|react-dom|scheduler|eve)[\/]/.test(id)) return "vendor";
        },
      },
    },
  },
  server: {
    port: 5173,
    // Don't watch eve's sandbox cache, the learner data or the Python venv. On Windows the
    // watcher's file handles make eve's atomic renames in .eve/ fail with EPERM.
    watch: { ignored: ["**/.eve/**", "**/.data/**", "**/voice-server/**"] },
  },
});
