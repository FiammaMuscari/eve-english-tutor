import { defineEval } from "eve/evals";
import { includes, satisfies } from "eve/evals/expect";

const KITCHEN = /kitchen|cook|chef|restaurant|service|shift|dish|menu|order|prep|line|rush|recipe|food|plate|station/i;

/**
 * Flamingo gets to know the learner and makes the chat about their world. Told once, in one
 * session, that they cook for a living, the next session's "work" scene happens in a kitchen
 * (without that memory the scene's default is a developer's stand-up).
 */
export default [
  defineEval({
    description: "Remembers what the learner does and sets the work scene in their world.",
    tags: ["personal"],
    async test(t) {
      const first = await t.send("[start]");
      const told = await first.session.send(
        "I work as a line cook in a professional kitchen. Friday nights are really busy for us.",
      );
      t.succeeded();
      t.check(told.reply ?? "", includes(/\?|Say:/));
      // The progress hook reads the turn after it settles (one short model call).
      await new Promise((r) => setTimeout(r, 12_000));

      const work = await t.send("[start: work]");
      t.check(work.reply ?? "", includes(KITCHEN));
      t.check(
        work.reply ?? "",
        satisfies((s: string) => !/stand-?up|pull request|sprint|deploy|developer/i.test(s), "not the default developer scene"),
      );
    },
  }),
];
