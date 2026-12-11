import { defineHook } from "eve/hooks";
import { deliveries, parts } from "eve/events";
import { analyzeTurn } from "../lib/analyze";
import { isNext, isStart, parseClarity, parseUnclear, stripNotes } from "../lib/markers";
import { learnerOf, learningOf, cleanVocab, learnAbout, markPracticed, newId, recordSpeech, recordVocabUse, updateData } from "../lib/store";
import type { SpeechSample } from "../lib/proficiency";

/**
 * After every conversation turn:
 * - opening turns ([start]): remember the greeting so Flamingo never repeats it;
 * - learner turns: count XP, record words Whisper heard unclearly (pronunciation), and
 *   analyze the English for mistakes, new vocabulary and facts about the learner.
 * Doing this in a hook (instead of trusting the model to call tools) makes tracking
 * reliable even with a small local model.
 */
export default defineHook({
  events: {
    async "turn.settled"(event, ctx) {
      if (event.data.outcome !== "completed") return;
      const turnId = event.data.turnId;
      const who = learnerOf(ctx); // this session's visitor: their progress, nobody else's

      const raw = deliveries(ctx.view, { turnId })
        .flatMap((d) => d.parts ?? [])
        .map((p) => (p.kind === "text" ? p.text : ""))
        .join("\n")
        .trim();
      // Internal prompts from the dashboard and schedules mention the planner subagent.
      // "Siguiente" says nothing about their English: no XP, no sample.
      if (!raw || /planner subagent/i.test(raw) || isNext(raw)) return;

      const tutor = parts(ctx.view, { turnId, kind: "text" })
        .filter((p) => p.phase === "reply")
        .map((p) => String(p.value ?? ""))
        .join("\n")
        .trim();

      if (isStart(raw)) {
        if (tutor)
          await updateData((data) => {
            data.greetings = [...data.greetings, tutor].slice(-15);
          }, who);
        return;
      }

      const learner = stripNotes(raw);
      const unclear = parseUnclear(raw);
      const clarity = parseClarity(raw);
      const at = new Date().toISOString();
      // A turn said in Spanish says nothing about their English (level, pronunciation or recall).
      const english = !raw.includes("[I said this in Spanish");
      // With a Speech check, the words it doesn't list were heard clearly: hard words among them
      // count as recalled. Without one (scores still on their way) there's no evidence either way.
      const said = english && clarity !== null ? learner.toLowerCase().match(/[a-z'-]+/g) ?? [] : [];

      await updateData((data) => {
        markPracticed(data);
        data.turns += 1;
        recordSpeech(data, clarity, unclear.map((u) => u.word), at, said);
        if (english) recordVocabUse(data, learner, at);
      }, who);
      // Learning Spanish: the turn counts (practice, XP), but the analysis below is made for English
      // (mistakes, level, sounds): it would grade their Spanish as bad English.
      if (learningOf(ctx) === "es") return;
      // Pronunciation attempts repeat a given phrase, and tiny replies ("yes", "okay") have no
      // grammar to check: skip the model call so the local model stays free for the next reply.
      if (!learner || /target "/.test(raw) || learner.split(/\s+/).length < 3) return;
      const addSample = (data: { samples: SpeechSample[] }, sample: SpeechSample) => {
        if (english) data.samples = [...(data.samples ?? []), sample].slice(-120);
      };

      try {
        const analysis = await analyzeTurn(learner, tutor, ctx.occurrence.abortSignal);
        await updateData((data) => {
          addSample(data, {
            at,
            text: learner,
            mistakes: analysis.mistakes.length,
            judged: analysis.level === "unclear" ? undefined : analysis.level,
          });
          // Skip mistakes Flamingo already logged itself in this turn (same original text).
          const recent = new Set(data.mistakes.slice(-20).map((m) => m.original.toLowerCase()));
          for (const m of analysis.mistakes)
            if (!recent.has(m.original.toLowerCase())) data.mistakes.push({ id: newId(), at, ...m });
          const known = new Set(data.vocab.map((v) => v.term.toLowerCase()));
          for (const v of analysis.vocab)
            if (!known.has(v.term.toLowerCase())) data.vocab.push({ id: newId(), at, ...v });
          // English on one side, Spanish on the other, nothing twice (also tidies what was saved before).
          data.vocab = cleanVocab(data.vocab, data.mistakes);
          const facts = new Set(data.profile.map((f) => f.toLowerCase()));
          for (const f of analysis.facts) if (!facts.has(f.toLowerCase())) data.profile.push(f);
          data.profile = data.profile.slice(-30);
          learnAbout(data, analysis);
        }, who);
        console.info(
          `[flamingo] tracked ${analysis.mistakes.length} mistake(s), ${analysis.vocab.length} expression(s), ${unclear.length} unclear word(s)`,
        );
      } catch (err) {
        console.warn("[flamingo] progress analysis failed", err);
        await updateData((data) => addSample(data, { at, text: learner }), who).catch(() => {});
      }
    },
  },
});
