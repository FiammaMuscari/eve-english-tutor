import { defineSandbox } from "eve/sandbox";
import { JustBashSandbox } from "eve/sandbox/just-bash";

/**
 * A pure-JavaScript sandbox. Flamingo runs no commands (its skills are already in its live notes), so it needs
 * no Vercel Sandbox VM (whose snapshot storage the free Hobby plan runs out of: every session then
 * logged a failed sandbox preparation). Free, instant, nothing to start.
 */
export const environment = JustBashSandbox.environment({ autoInstall: false });
export default defineSandbox(() => environment.open());
