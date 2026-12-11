import { eveChannel } from "eve/channels/eve";
import { localDev, none, vercelOidc, type AuthFn } from "eve/channels/auth";
import { deviceAuth, GUEST, learnerOf } from "../lib/store";

/**
 * Each device that opens the app sends its own random id (web/learner.ts). It becomes the
 * session's caller, so every tool, hook and instruction of that session reads and writes that
 * visitor's progress and nobody else's. It isn't a sign-in: whoever holds the id is that learner.
 */
const device: AuthFn<Request> = (request) => {
  const learner = learnerOf(request);
  return learner === GUEST ? null : deviceAuth(learner);
};

export default eveChannel({
  auth: [
    device,
    // Lets the eve TUI and your Vercel deployments reach the deployed agent.
    vercelOidc(),
    // Open on localhost for `eve dev` and the REPL; ignored in production.
    localDev(),
    // Flamingo is a public demo: anyone with the link can talk to it, no sign-in.
    // The brain runs on Gemini's free tier (no billing), so the worst case of abuse is
    // hitting the free rate limit, not a bill. Callers without a device id share the guest
    // progress.
    none(),
  ],
});
