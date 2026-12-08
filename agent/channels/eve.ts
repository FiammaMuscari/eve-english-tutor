import { eveChannel } from "eve/channels/eve";
import { localDev, none, vercelOidc } from "eve/channels/auth";

export default eveChannel({
  auth: [
    // Lets the eve TUI and your Vercel deployments reach the deployed agent.
    vercelOidc(),
    // Open on localhost for `eve dev` and the REPL; ignored in production.
    localDev(),
    // Flamingo is a public demo: anyone with the link can talk to it, no sign-in.
    // The brain runs on Gemini's free tier (no billing), so the worst case of abuse is
    // hitting the free rate limit, not a bill. Swap this for a real auth provider
    // (Auth.js, Clerk, ...) before storing anything private per learner.
    none(),
  ],
});
