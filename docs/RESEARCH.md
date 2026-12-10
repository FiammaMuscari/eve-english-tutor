# The research behind Flamingo

Flamingo is a voice-first, game-flavored mobile tutor for Spanish speakers learning English. This
page maps what the research on mobile language learning, speech recognition, pronunciation
teaching, feedback and memory says to what the code does, file by file.

Two rules for this page:

- **Every reference was checked** against its publisher or index record (authors, year, venue,
  DOI). Numbers are quoted only where the paper's abstract states them.
- **These are design reasons, not results.** Nobody has run a controlled study on Flamingo. Where
  the evidence is mixed or doesn't support a popular claim, the page says so.

## At a glance

| What the research says | What Flamingo does | Where |
|---|---|---|
| Speaking with a dialogue system improves L2 speaking; phones work for language learning | The whole app is a spoken conversation on your phone | `web/Talk.tsx`, `agent/instructions.md` |
| Teach for being understood, not for sounding native; errors that change the word matter most | Tips ordered by how much the sound matters; `th` comes last | `agent/lib/sounds.ts` |
| Speech-recognition feedback works best when it is explicit and about single sounds | "«ship» sonó como «sheep»: su i es corta" instead of "wrong, try again" | `web/contrasts.ts`, `web/practice.ts` |
| Spanish speakers have predictable trouble spots | Contrasts, tips, phrases and error analysis built for Spanish as the first language | `web/contrasts.ts`, `agent/lib/phrases.ts`, `agent/lib/analyze.ts` |
| Prompting learners to fix a mistake themselves beats telling them again | First time: the fix. A repeated kind of mistake: a prompt to try again | `selfRepair()` in `agent/instructions/learner-progress.ts` |
| Reviews spread over days, and having to produce the item, beat cramming and re-reading | Hard words and taught expressions come back on an expanding schedule, and the learner has to say them | `agent/lib/review.ts`, `agent/lib/store.ts` |
| Game mechanics help a little, and some (leaderboards, guilt) backfire | XP and a streak, kept apart from the measured level; no rankings, no pressure | `levelOf()` in `agent/lib/store.ts` |
| Motivation needs autonomy, competence and relatedness | You choose topic, pace and voice; you see real progress; Flamingo knows your world | `web/Talk.tsx`, `web/Dashboard.tsx`, `learnAbout()` |
| Time pressure costs accuracy | Calm timers by default, and a "no clock" mode | `PACES` in `web/Talk.tsx` |

## 1. Why a phone, and why out loud

A meta-analysis of 44 studies found a moderate overall effect (0.55) for mobile-assisted language
instruction (Sung, Chang & Yang, 2015). The picture is less rosy up close: reviewing twenty years
of projects, Burston (2015) found only 19 of 291 studies reliable enough to count, 15 of them
clearly positive. For speaking in particular, a 2026 meta-analysis of 16 studies of dialogue-based
systems (the family Flamingo belongs to) reports a moderate effect on speaking (g = .61) (Hou &
Min, 2026). And the single-app evidence is modest: nine learners improved with Duolingo, with a
moderate link between time on the app and gains, and with frustration along the way (Loewen et
al., 2019).

Whether someone speaks at all depends on the situation, not only on what they know: that is
"willingness to communicate" (MacIntyre, Clément, Dörnyei & Noels, 1998), and fear of being judged
is one of the three parts of language anxiety (Horwitz, Horwitz & Cope, 1986). A voice assistant
raised willingness to communicate and lowered speaking anxiety in 112 teenagers over two weeks
(Tai & Chen, 2023). **It is not a settled finding**: El Shazly (2021) found chatbots did not
reduce speaking anxiety. So Flamingo makes no anxiety claim. It only removes the known triggers:
nobody listens, mistakes are welcome, nothing is graded in public.

*In the code:* the conversation is the product (`web/Talk.tsx`); replies are one to three spoken
sentences that always end with a question (`agent/instructions.md`); Flamingo leads, so the
learner never faces a blank page.

## 2. Pronunciation: be understood first

**Intelligibility, not nativeness.** Pronunciation teaching has two competing goals, sounding
native or being understood (Levis, 2005), and the research-based position is that mutual
intelligibility comes first (Derwing & Munro, 2005). A strong accent and being understood are
different things: speech rated as heavily accented is often still fully intelligible (Munro &
Derwing, 1995).

**Not all errors cost the same.** Sound contrasts can be ranked by functional load, roughly how
many words a contrast keeps apart (Brown, 1988), and errors on high-load contrasts hurt
comprehensibility more than errors on low-load ones (Munro & Derwing, 2006). The English `th`
sounds are the usual example of a lower-load contrast: "tink" for "think" sounds foreign and is
mostly understood anyway.

*In the code:* `soundTips()` in `agent/lib/sounds.ts` gives at most two tips per word, sorted by
that priority: vowels that change the word (ship/sheep, the cup vowel), then b/v and extra
syllables ("eschool", "work-ed"), then z, j, y and sh, then h and w, and `th` last. Before this
ordering, `th` came first.

**What speech recognition is good for.** A meta-analysis of 15 studies found a medium overall
effect of ASR on pronunciation (g = 0.69). Explicit corrective feedback beat dictation-style
feedback (just seeing what the machine wrote), the effect was large for single sounds and small
for rhythm and intonation, and short treatments showed no advantage (Ngo, Chen & Lai, 2024). In a
controlled study of L2 Dutch, learners with ASR feedback improved more on the targeted sounds than
learners without it (Neri, Cucchiarini & Strik, 2008), and ASR practice raised learners' sense that they
can work on pronunciation on their own (McCrocklin, 2016).

*In the code:* three layers of feedback, from implicit to explicit.

1. Every word is colored by how confidently it was recognized (`grade()` in `web/practice.ts`).
2. In practice, a second recognizer with no language model spells what it actually heard
   (`web/literal.ts`), because ordinary recognizers "fix" your pronunciation for you.
3. When a word came out as a *different word* through a contrast Spanish lacks, the app names the
   contrast in one line (`confusion()` in `web/contrasts.ts`). `compare()` in `web/practice.ts`
   lines up what was said with the phrase and pairs each missed word with what was heard in its
   place. The same note goes to the tutor, which then explains the difference.

The limits are real: this detects word-for-word swaps, not sounds. A mispronunciation that
doesn't land on another English word gets the color and the general tip, not a diagnosis. And as
the meta-analysis says, it covers single sounds, not rhythm or intonation.

**Spanish as the starting point.** Spanish has five vowels and English more than twice as many.
The consonant systems are similar, but the vowels and sentence stress differ greatly and cause
difficulty (Coe, 2001). Spanish speakers tend to hear English /æ/ as Spanish /a/
and show little sign of treating /ɪ/ as a new vowel (Flege, 1991); how they come to tell *ship*
from *sheep* is a studied problem in its own right (Escudero & Boersma, 2004). A vowel before
s + consonant ("eschool") is systematic, and more frequent after a consonant than after a vowel
(Carlisle, 1991). Gómez González & Sánchez Roura (2016) is the full contrastive reference.

*In the code:* the ten contrasts in `web/contrasts.ts` (i/ee, b/v, sh/ch, y/j, th, s/z, h, the
"e" before s, dropped -ed, short vowels), the minimal-pair phrases in `agent/lib/phrases.ts`
("The ship is full of sheep"), and the phrase picker, which half of the time aims at a sound the
learner keeps missing (`pickPhrase()`).

**Listen, then say it.** Eight weeks of short shadowing sessions on a phone improved
comprehensibility and fluency, though not accent (Foote & McDonough, 2017), which fits the
intelligibility goal. Practice mode is a relative of shadowing, not the same thing: Flamingo
says the phrase, then you say it. High-variability training (many different voices) improves
perception and production lastingly (Thomson, 2018); Flamingo offers five voices but doesn't
rotate them on purpose yet.

## 3. Correcting without killing the conversation

In classrooms, teachers mostly recast (say it back correctly), and recasts are the feedback least
likely to make the learner repair anything; prompts that push the learner to fix it themselves
(elicitation, a hint about the rule, a request to try again) are the ones that do (Lyster &
Ranta, 1997). Across 15 studies, oral feedback has durable effects, larger for prompts than for
recasts (Lyster & Saito, 2010). A second meta-analysis found a medium overall effect that holds
over time, and that the effects of implicit feedback are better maintained (Li, 2010). The two
don't fully agree, so Flamingo uses both.

*In the code:* by default, a mistake gets one short recast and the chat goes on (`FIX_FIRST` in
`agent/instructions/learner-progress.ts`): cheap, and it keeps the learner talking. When a kind of
mistake has been logged three times or more, hearing the answer again teaches little, so
`selfRepair()` switches to a prompt: "Almost! Can you say that again in the past?". Which
mistakes count comes from the analysis hook (`agent/hooks/track-progress.ts`), which classifies
each one. That hook is written for Spanish speakers: it looks for calques and transfer errors, and
dropped subjects are a documented one (White, 1985).

## 4. Memory: come back later, and make them say it

Spreading reviews out beats massing them, and the best gap grows with how long you want to
remember (Cepeda, Pashler, Vul, Wixted & Rohrer, 2006). Being tested beats studying again on
delayed tests, though not five minutes later (Roediger & Karpicke, 2006).

*In the code:* `agent/lib/review.ts` is a small Leitner scheduler. Two kinds of item enter it: the
words the learner mispronounces, and the expressions Flamingo taught them. Each recall on a day
the item is due moves it one box up, with the next review after 1, 3, 7, 14 and then 30 days; a
miss sends it back to the start. Three spaced recalls and it counts as learned. The evidence for
*expanding* gaps over equal ones is limited: what matters is the amount of spacing (Nakata, 2015).
The expanding schedule is a practical choice (fewer reviews of what's known), not a claim that it
is optimal.

The review is retrieval, not re-reading: when something is due, the tutor's live notes tell it to
ask a question whose natural answer needs the item, and never to say a due expression first.
Recall is detected, not self-reported: a hard word counts when the recognizer heard it clearly, an
expression when the learner used it (`recordSpeech()`, `recordVocabUse()` in
`agent/lib/store.ts`). A next step would be fitting the schedule to each learner's own forgetting,
as Duolingo's half-life regression does (Settles & Meeder, 2016); Flamingo has one learner per
install and too little data for that.

## 5. Game mechanics: a little, on purpose

Gamification has small positive effects on learning (g = .49), motivation (g = .36) and behavior
(g = .25), and only the first survives in the more rigorous studies (Sailer & Homner, 2020). In
English learning specifically, 22 studies report positive outcomes, but none can say which game
element did it (Dehghanzadeh, Fardanesh, Hatami, Talaee & Noroozi, 2021). Effects depend heavily
on context and user (Hamari, Koivisto & Sarsa, 2014). And it can backfire: a course with a
leaderboard and badges ended with lower motivation, satisfaction and exam scores than a
non-gamified one (Hanus & Fox, 2015). Streaks cut both ways: an intact one raises engagement, a
broken one lowers it, less so when it can be repaired (Silverman & Barasch, 2023).

*In the code:* XP and a practice level reward showing up (`levelOf()` in `agent/lib/store.ts`),
and they are deliberately separate from the measured English level, which practice alone never
raises (`agent/lib/proficiency.ts`). There is no leaderboard and no badge wall. The streak is
shown and never used to pressure: no "you'll lose it" messages. A way to repair a broken streak
is the obvious next step from Silverman & Barasch and isn't built.

Self-determination theory names three needs behind lasting motivation: autonomy, competence and
relatedness (Ryan & Deci, 2000). Flamingo's version of each: the learner picks the topic, the pace
and the voice; progress is shown as evidence (a measured level, words learned, clarity over time);
and the tutor gets to know them (next section).

## 6. Made for one person

Flamingo learns what the learner does and what they like from what they say, with no form to
fill in (`world` and `interests` in `agent/lib/analyze.ts`, kept by `learnAbout()`), and uses it
on every turn (`worldNotes()`): a line cook gets kitchen English, a developer gets stand-ups and
pull requests. Until it knows, it asks, one natural question at a time. Willingness to speak depends on
the situation (MacIntyre et al., 1998), and a topic you know and care about is a friendlier
situation; being known is the relatedness of the previous section. That reasoning is ours: there
is no study behind this specific mechanism. It is a product decision the theory doesn't contradict.

For something current, Flamingo can bring up films, series, music, games and sports events from
Wikipedia's most-read list of the day (`agent/lib/fresh.ts`); news, politics and deaths are
filtered out.

## 7. Timers

Speakers who can plan as they talk, without time pressure, produce more accurate and more complex
language (Yuan & Ellis, 2003). Practice has a clock because a clock keeps a session moving, but
the default is the slow one (two minutes per exercise), and "Sin reloj" removes it (`PACES` in
`web/Talk.tsx`).

## What this page does not claim

- That Flamingo has been shown to work. The store keeps the numbers a study would need (clarity
  over time, mistakes per 100 words, items learned and when), and nothing more.
- That the recognizer is a judge of pronunciation. It is a listener that is easier or harder to
  convince; the literal ear is closer to a judge, and still not one.
- That chatbots reduce speaking anxiety. The evidence is split (section 1).
- That the measured level is a certificate. It is an estimate from a handful of signals, shown
  with its confidence (see the README).

## References

- Brown, A. (1988). Functional load and the teaching of pronunciation. *TESOL Quarterly, 22*(4), 593–606. https://doi.org/10.2307/3587258
- Burston, J. (2015). Twenty years of MALL project implementation: A meta-analysis of learning outcomes. *ReCALL, 27*(1), 4–20. https://doi.org/10.1017/S0958344014000159
- Carlisle, R. S. (1991). The influence of environment on vowel epenthesis in Spanish/English interphonology. *Applied Linguistics, 12*(1), 76–95. https://doi.org/10.1093/applin/12.1.76
- Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. *Psychological Bulletin, 132*(3), 354–380. https://doi.org/10.1037/0033-2909.132.3.354
- Coe, N. (2001). Speakers of Spanish and Catalan. In M. Swan & B. Smith (Eds.), *Learner English* (2nd ed., pp. 90–112). Cambridge University Press. https://doi.org/10.1017/CBO9780511667121.008
- Dehghanzadeh, H., Fardanesh, H., Hatami, J., Talaee, E., & Noroozi, O. (2021). Using gamification to support learning English as a second language: A systematic review. *Computer Assisted Language Learning, 34*(7), 934–957. https://doi.org/10.1080/09588221.2019.1648298
- Derwing, T. M., & Munro, M. J. (2005). Second language accent and pronunciation teaching: A research-based approach. *TESOL Quarterly, 39*(3), 379–397. https://doi.org/10.2307/3588486
- El Shazly, R. (2021). Effects of artificial intelligence on English speaking anxiety and speaking performance: A case study. *Expert Systems, 38*(3), e12667. https://doi.org/10.1111/exsy.12667
- Escudero, P., & Boersma, P. (2004). Bridging the gap between L2 speech perception research and phonological theory. *Studies in Second Language Acquisition, 26*(4), 551–585. https://doi.org/10.1017/S0272263104040021
- Flege, J. E. (1991). The interlingual identification of Spanish and English vowels: Orthographic evidence. *Quarterly Journal of Experimental Psychology Section A, 43*(3), 701–731. https://doi.org/10.1080/14640749108400993
- Foote, J. A., & McDonough, K. (2017). Using shadowing with mobile technology to improve L2 pronunciation. *Journal of Second Language Pronunciation, 3*(1), 34–56. https://doi.org/10.1075/jslp.3.1.02foo
- Gómez González, M. Á., & Sánchez Roura, T. (2016). *English pronunciation for speakers of Spanish*. De Gruyter Mouton. https://doi.org/10.1515/9781501510977
- Hamari, J., Koivisto, J., & Sarsa, H. (2014). Does gamification work? A literature review of empirical studies on gamification. *Proceedings of the 47th Hawaii International Conference on System Sciences*, 3025–3034. https://doi.org/10.1109/HICSS.2014.377
- Hanus, M. D., & Fox, J. (2015). Assessing the effects of gamification in the classroom: A longitudinal study on intrinsic motivation, social comparison, satisfaction, effort, and academic performance. *Computers & Education, 80*, 152–161. https://doi.org/10.1016/j.compedu.2014.08.019
- Horwitz, E. K., Horwitz, M. B., & Cope, J. (1986). Foreign language classroom anxiety. *The Modern Language Journal, 70*(2), 125–132. https://doi.org/10.1111/j.1540-4781.1986.tb05256.x
- Hou, Z., & Min, S. (2026). Dialogue-based CALL systems for L2 speaking development: A three-level meta-analysis. *ReCALL, 38*(1), 40–56. https://doi.org/10.1017/S0958344025100268
- Levis, J. M. (2005). Changing contexts and shifting paradigms in pronunciation teaching. *TESOL Quarterly, 39*(3), 369–377. https://doi.org/10.2307/3588485
- Li, S. (2010). The effectiveness of corrective feedback in SLA: A meta-analysis. *Language Learning, 60*(2), 309–365. https://doi.org/10.1111/j.1467-9922.2010.00561.x
- Loewen, S., Crowther, D., Isbell, D. R., Kim, K. M., Maloney, J., Miller, Z. F., & Rawal, H. (2019). Mobile-assisted language learning: A Duolingo case study. *ReCALL, 31*(3), 293–311. https://doi.org/10.1017/S0958344019000065
- Lyster, R., & Ranta, L. (1997). Corrective feedback and learner uptake: Negotiation of form in communicative classrooms. *Studies in Second Language Acquisition, 19*(1), 37–66. https://doi.org/10.1017/S0272263197001034
- Lyster, R., & Saito, K. (2010). Oral feedback in classroom SLA: A meta-analysis. *Studies in Second Language Acquisition, 32*(2), 265–302. https://doi.org/10.1017/S0272263109990520
- MacIntyre, P. D., Clément, R., Dörnyei, Z., & Noels, K. A. (1998). Conceptualizing willingness to communicate in a L2: A situational model of L2 confidence and affiliation. *The Modern Language Journal, 82*(4), 545–562. https://doi.org/10.1111/j.1540-4781.1998.tb05543.x
- McCrocklin, S. M. (2016). Pronunciation learner autonomy: The potential of automatic speech recognition. *System, 57*, 25–42. https://doi.org/10.1016/j.system.2015.12.013
- Munro, M. J., & Derwing, T. M. (1995). Foreign accent, comprehensibility, and intelligibility in the speech of second language learners. *Language Learning, 45*(1), 73–97. https://doi.org/10.1111/j.1467-1770.1995.tb00963.x
- Munro, M. J., & Derwing, T. M. (2006). The functional load principle in ESL pronunciation instruction: An exploratory study. *System, 34*(4), 520–531. https://doi.org/10.1016/j.system.2006.09.004
- Nakata, T. (2015). Effects of expanding and equal spacing on second language vocabulary learning. *Studies in Second Language Acquisition, 37*(4), 677–711. https://doi.org/10.1017/S0272263114000825
- Neri, A., Cucchiarini, C., & Strik, H. (2008). The effectiveness of computer-based speech corrective feedback for improving segmental quality in L2 Dutch. *ReCALL, 20*(2), 225–243. https://doi.org/10.1017/S0958344008000724
- Ngo, T. T.-N., Chen, H. H.-J., & Lai, K. K.-W. (2024). The effectiveness of automatic speech recognition in ESL/EFL pronunciation: A meta-analysis. *ReCALL, 36*(1), 4–21. https://doi.org/10.1017/S0958344023000113
- Roediger, H. L., & Karpicke, J. D. (2006). Test-enhanced learning: Taking memory tests improves long-term retention. *Psychological Science, 17*(3), 249–255. https://doi.org/10.1111/j.1467-9280.2006.01693.x
- Ryan, R. M., & Deci, E. L. (2000). Self-determination theory and the facilitation of intrinsic motivation, social development, and well-being. *American Psychologist, 55*(1), 68–78. https://doi.org/10.1037/0003-066X.55.1.68
- Sailer, M., & Homner, L. (2020). The gamification of learning: A meta-analysis. *Educational Psychology Review, 32*(1), 77–112. https://doi.org/10.1007/s10648-019-09498-w
- Settles, B., & Meeder, B. (2016). A trainable spaced repetition model for language learning. *Proceedings of the 54th Annual Meeting of the Association for Computational Linguistics*, 1848–1858. https://doi.org/10.18653/v1/P16-1174
- Silverman, J., & Barasch, A. (2023). On or off track: How (broken) streaks affect consumer decisions. *Journal of Consumer Research, 49*(6), 1095–1117. https://doi.org/10.1093/jcr/ucac029
- Sung, Y.-T., Chang, K.-E., & Yang, J.-M. (2015). How effective are mobile devices for language learning? A meta-analysis. *Educational Research Review, 16*, 68–84. https://doi.org/10.1016/j.edurev.2015.09.001
- Tai, T.-Y., & Chen, H. H.-J. (2023). The impact of Google Assistant on adolescent EFL learners' willingness to communicate. *Interactive Learning Environments, 31*(3), 1485–1502. https://doi.org/10.1080/10494820.2020.1841801
- Thomson, R. I. (2018). High variability [pronunciation] training (HVPT). *Journal of Second Language Pronunciation, 4*(2), 208–231. https://doi.org/10.1075/jslp.17038.tho
- White, L. (1985). The "pro-drop" parameter in adult second language acquisition. *Language Learning, 35*(1), 47–61. https://doi.org/10.1111/j.1467-1770.1985.tb01014.x
- Yuan, F., & Ellis, R. (2003). The effects of pre-task planning and on-line planning on fluency, complexity and accuracy in L2 monologic oral production. *Applied Linguistics, 24*(1), 1–27. https://doi.org/10.1093/applin/24.1.1
