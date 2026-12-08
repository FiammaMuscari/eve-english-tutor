import { defineConfig } from "vite";

// Serves the built app (dist/) for the browser tests, without starting the eve agent:
// the tests mock the server API.
export default defineConfig({});
