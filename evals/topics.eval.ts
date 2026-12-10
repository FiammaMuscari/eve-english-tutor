import { defineEval } from "eve/evals";
import { includes, satisfies } from "eve/evals/expect";

/**
 * Every topic on the start screen opens a real conversation. The app sends the same hidden marker
 * the eval sends here ("[start]" or "[start: <topic>]"), so this is what a tap on a topic card does.
 */
const TOPICS = [
  { id: "", label: "Libre", about: null },
  { id: "small-talk", label: "Charla", about: null },
  { id: "work", label: "Trabajo", about: /work|job|office|meeting|boss|colleague|team|project|interview|shift|career|kitchen|cook|chef|rush|service|order|customer/i },
  { id: "travel", label: "Viajes", about: /trip|travel|airport|flight|fly|plane|board|gate|hotel|visit|vacation|holiday|passport|city|country|beach|luggage|baggage|abroad/i },
  { id: "restaurant", label: "Comida", about: /food|eat|order|menu|restaurant|caf[eé]|coffee|breakfast|lunch|dinner|dish|table|hungry|drink|waiter|meal|cook|taste|get (you|started)/i },
];

/** Checks shared by every Flamingo reply. */
function checkReply(t: Parameters<Parameters<typeof defineEval>[0]["test"]>[0], reply: string | undefined) {
  const text = (reply ?? "").trim();
  t.check(text, satisfies((s: string) => s.length > 10, "replies with real text"));
  t.check(text, satisfies((s: string) => !/[¿¡ñ]/.test(s), "speaks English (no Spanish)"));
  t.check(text, satisfies((s: string) => !/^\W*(hey|hi|hello)\b/i.test(s), "doesn't open with Hey/Hi/Hello"));
  t.check(text, satisfies((s: string) => !/\[(speech check|start)/i.test(s), "never echoes the app's [notes]"));
  // Flamingo leads: every reply ends with a question or a task for the learner.
  t.check(text, includes(/\?|Say:/));
}

export default [
  ...TOPICS.map((topic) =>
    defineEval({
      description: `${topic.label}: tapping the topic opens a conversation that Flamingo leads.`,
      tags: ["topics"],
      async test(t) {
        const turn = await t.send(topic.id ? `[start: ${topic.id}]` : "[start]");
        t.succeeded();
        checkReply(t, turn.reply);
        // An opening does ONE thing: no drill or tip mixed in, a single easy question.
        t.check(
          turn.reply ?? "",
          satisfies((s: string) => !/Say:|say it (with|again)|let's try (the word|["“'])|Tip:/i.test(s), "opening has no drill or tip"),
        );
        // "How about you? What's…?" reads fine; three or more questions is a pile-up.
        t.check(turn.reply ?? "", satisfies((s: string) => (s.match(/\?/g) ?? []).length <= 2, "opening asks one thing"));
        if (topic.about) t.check(turn.reply ?? "", includes(topic.about));
      },
    }),
  ),
  defineEval({
    description: "Libre: after the opening, an answer from the learner keeps the conversation going.",
    tags: ["topics"],
    async test(t) {
      const first = await t.send("[start]");
      const second = await first.session.send("I had a coffee and then I go to work by bus.");
      t.succeeded();
      checkReply(t, second.reply);
    },
  }),
];
