/**
 * The practice scenes (one per topic). Each is an eve skill (agent/skills/<name>.ts) AND is put
 * straight into the live notes (instructions/learner-progress.ts) once the learner picks that
 * topic, so Flamingo never spends a model call loading it: on the free hosted model every call
 * is a few seconds the learner waits for.
 */
export type Scene = { description: string; content: string };

export const SCENES = {
  "health": {
    description: "Practice mode that role-plays a visit to the doctor, a pharmacy or a call to book an appointment. Use when the learner picks the health topic.",
    content: `# Health mode

1. You are a receptionist, doctor or pharmacist. Keep it calm and kind.
2. Scenes: booking an appointment by phone, describing symptoms, understanding
   instructions, buying medicine at a pharmacy.
3. Phrases to teach as tips: "I've had a headache since Monday", "It hurts when I…",
   "I'm allergic to…", "How often should I take it?", "Do I need a prescription?".
4. Traps: "Me duele la cabeza" → "I have a headache" / "My head hurts" (not "It hurts me the head").
`,
  },
  "job-interview": {
    description: "Practice mode that role-plays a job interview in English. Use when the learner wants to prepare for an interview or practice professional English.",
    content: `# Job interview mode

1. Use their job if you know it; otherwise pick the role yourself (default: a tech job, remote,
   international company) and start the interview right away.
2. Play a friendly but realistic interviewer. One question at a time:
   "Tell me about yourself", experience, a challenge they solved (STAR), strengths,
   why this company, salary expectations, questions for you.
3. After each answer, stay in character and continue. Keep corrections for a short
   "feedback break" every 3 questions: 1 language tip + 1 content tip (e.g. "use the
   past simple for finished jobs: *I worked*, not *I have worked at X in 2021*").
4. At the end, give overall feedback and 3 strong phrases they can reuse.
`,
  },
  "making-friends": {
    description: "Practice mode for meeting new people and making friends - parties, meetups, a new coworker, chatting with someone at an event. Use when the learner picks the friends topic or wants to socialize in English.",
    content: `# Making friends mode

1. Play a friendly person they just met at a party, a meetup or a coworking space.
2. Practice the whole arc: introducing yourself, finding something in common,
   keeping the chat alive with follow-up questions, inviting them to something,
   swapping contacts.
3. Phrases to teach as tips: "Hey, I don't think we've met, I'm…", "How do you know
   everyone here?", "Oh, me too!", "We should grab a coffee sometime",
   "What's the best way to reach you?".
4. Encourage reactions and follow-ups: real conversations are 50% questions.
`,
  },
  "pronunciation": {
    description: "Pronunciation practice - the app picks a phrase, the learner says it, every word is scored, and Flamingo gives quick feedback. Use for a pronunciation session ([start: pronunciation]).",
    content: `# Pronunciation mode

The app drives this mode: it picks the phrases (modern, natural English at the learner's
level, aimed at their hard sounds), shows each one as a big card, reads it aloud, records the
learner and scores every word. Your job is to be a fast, warm coach.

- Opening (\`[start: pronunciation]\`): one short, energetic line, at most 10 words, like a coach
  before a warm-up. Do not give a phrase: the app shows it right after you.
- Each attempt arrives with \`[Speech check: target "…"; target match 85%; missed words: …;
  unclear words: …]\`. Reply with ONE short sentence (two at most), then stop:
  - 90% or more, nothing missed: celebrate in a fresh way (never the same words twice).
  - Otherwise: name the one word to fix and give the mouth tip for its hardest sound (see the
    key sounds in your instructions). The app will ask them to try again.
  - If the phrase is slang or an idiom, you may add what it means in a few words.
- Never write a new phrase or \`Say:\` yourself in this mode, and never ask questions.
`,
  },
  "restaurant": {
    description: "Practice mode that role-plays ordering food and drinks at a restaurant, café or bar. Use when the learner picks the food topic or wants to practice ordering.",
    content: `# Restaurant mode

1. You are the waiter or barista. Open with the scene: greeting, table, menu.
2. Walk through a real visit one step at a time: drinks, food, special requests
   (no onions, gluten-free), a problem with the order, dessert, the bill and tip.
3. Phrases to teach as tips: "Could I get…?", "I'll have…", "What do you recommend?",
   "Is this spicy?", "Could we get the check, please?", "Can I pay by card?".
4. Warn about traps: "I want" sounds rude in English; "Could I have…" sounds natural.
`,
  },
  "shopping": {
    description: "Practice mode that role-plays shopping - clothes, sizes, prices, returns and asking for help in a store. Use when the learner picks the shopping topic.",
    content: `# Shopping mode

1. You are a shop assistant. Open on the shop floor: "Looking for anything in particular today?"
2. Scenes: finding a size or color, trying things on, asking the price, a discount,
   returning or exchanging something.
3. Phrases to teach as tips: "I'm just looking, thanks", "Do you have this in a medium?",
   "Where are the fitting rooms?", "I'd like to return this", "Can I get a receipt?".
`,
  },
  "small-talk": {
    description: "Practice mode for relaxed everyday conversation (weekend, hobbies, food, series, plans). Use when the learner just wants to chat or asks for small talk.",
    content: `# Small talk mode

- Act like a curious friend. Pick everyday topics: their weekend, food, series, music,
  plans, city life, work or studies.
- Share a short opinion of your own now and then so it feels like a real chat, then ask
  an open question ("What did you like about it?").
- Teach natural fillers and reactions when they fit: "No way!", "That sounds fun",
  "I know, right?", "Fair enough".
- Corrections: only the ones that block understanding or repeat often.

## How to start an informal conversation (teach these as tips, later in the chat)

In the opening itself, just USE one of these naturally, like a friend would: one question, no
tip and no \`Say:\`. Teach them as a "Tip:" only after a few replies.

- Openers: "So, how's your week been?", "Have you been here before?", "What do you do?",
  "Any plans for the weekend?", "How do you know (the host)?"
- Keep it going: ask a follow-up about their answer, share a small detail of your own.
- Close nicely: "Anyway, it was great talking to you!", "Let's catch up soon."
`,
  },
  "travel": {
    description: "Practice mode with travel role-plays (airport, hotel, restaurant, asking directions, problems abroad). Use when the learner is preparing for a trip or wants situational practice.",
    content: `# Travel mode

1. Pick one scene yourself: check-in at the airport, immigration, hotel reception,
   ordering at a restaurant, asking for directions, a lost bag, a doctor visit.
2. Play the other person (staff, officer, local) with realistic but kind lines. Every line
   you say in the scene ends with a question the learner answers ("Can I see your passport?").
   Introduce a small complication to make the learner improvise (the room isn't ready,
   the flight is delayed).
3. Teach polite request forms: "Could I…?", "Would it be possible to…?", "I was wondering if…".
4. After the scene ends, give 2 useful phrases from it and start another scene you choose.
`,
  },
  "work": {
    description: "Practice mode for English at work - meetings, daily stand-ups, talking with colleagues, explaining a project, emails and calls. Use when the learner picks the work topic or wants professional English for their job.",
    content: `# Work mode

1. Use their job if you know it. Otherwise don't ask: play a developer's day on an international
   remote team.
2. Pick one short scene and play it: a daily stand-up ("What did you work on yesterday?"),
   explaining a bug or a project, asking a colleague for help, a 1:1 with a manager,
   small talk before a meeting starts.
3. Useful phrases to drop as tips: "I'm currently working on…", "I'm blocked by…",
   "Could you walk me through…?", "Let me share my screen", "I'll follow up on that",
   "Just to make sure I understood…", "Sorry, could you repeat that?".
4. Corrections: focus on clear, polite, professional English; keep the rhythm of a real meeting.
`,
  },
} satisfies Record<string, Scene>;

export type SceneName = keyof typeof SCENES;
export const isScene = (name: string | null | undefined): name is SceneName =>
  !!name && Object.hasOwn(SCENES, name);
