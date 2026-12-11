/**
 * Phrases for pronunciation practice the other way round: English speakers learning Spanish.
 * Neutral Latin American Spanish, the way people really talk, plus short drills for the sounds
 * English speakers find hardest: the tapped r and the rolled rr, ñ, the Spanish j, pure vowels
 * and where the stress falls. `meaning` is in English (the learner's language here).
 */
import type { Phrase } from "./phrases";

export const PHRASES_ES: Phrase[] = [
  // Everyday, easy
  { text: "¿Me das un vaso de agua, por favor?", level: "A", kind: "everyday" },
  { text: "Hoy hace mucho calor.", level: "A", kind: "everyday" },
  { text: "Voy caminando al trabajo.", level: "A", kind: "everyday" },
  { text: "Mi hermano trabaja en un hospital.", level: "A", kind: "everyday" },
  { text: "¿A qué hora abre el banco?", level: "A", kind: "everyday" },
  { text: "Tengo hambre, vamos a comer algo.", level: "A", kind: "everyday" },
  { text: "Muchas gracias, eres muy amable.", level: "A", kind: "everyday" },
  { text: "¡Que tengas un buen fin de semana!", level: "A", kind: "everyday" },
  { text: "Anoche vimos una película.", level: "A", kind: "everyday" },
  { text: "Ella vive en una casa muy grande.", level: "A", kind: "everyday" },
  // Natural, connected
  { text: "¿Qué vas a hacer este fin de semana?", level: "B", kind: "connected" },
  { text: "No estoy seguro, pero creo que sí.", level: "B", kind: "connected" },
  { text: "Déjame pensarlo y te aviso.", level: "B", kind: "connected" },
  { text: "Llevo toda la semana trabajando en eso.", level: "B", kind: "connected" },
  { text: "No es para tanto, de verdad.", level: "B", kind: "connected" },
  { text: "Depende del clima, la verdad.", level: "B", kind: "connected" },
  { text: "Me tengo que ir, hablamos luego.", level: "B", kind: "connected" },
  { text: "¿Dónde pusiste las llaves?", level: "B", kind: "connected" },
  { text: "Debí llamarte antes, perdón.", level: "B", kind: "connected" },
  { text: "Se me olvidó por completo.", level: "B", kind: "connected" },
  // Expressions people really use
  { text: "Estoy hecho polvo.", level: "B", kind: "idiom", meaning: "I'm exhausted" },
  { text: "Vale la pena.", level: "A", kind: "idiom", meaning: "it's worth it" },
  { text: "Me da igual.", level: "A", kind: "idiom", meaning: "I don't mind either way" },
  { text: "No tengo ni idea.", level: "A", kind: "idiom", meaning: "I have no idea" },
  { text: "Diste en el clavo.", level: "B", kind: "idiom", meaning: "you nailed it" },
  { text: "Es pan comido.", level: "B", kind: "idiom", meaning: "it's a piece of cake" },
  { text: "Te mantengo al tanto.", level: "B", kind: "idiom", meaning: "I'll keep you posted" },
  { text: "Cuesta un ojo de la cara.", level: "C", kind: "idiom", meaning: "it costs an arm and a leg" },
  { text: "Más vale tarde que nunca.", level: "B", kind: "idiom", meaning: "better late than never" },
  { text: "¿Me echas una mano?", level: "B", kind: "idiom", meaning: "can you give me a hand?" },
  // Sound drills
  { text: "El perro de Rosa corre rápido.", level: "B", kind: "twister" },
  { text: "Pero el perro no para.", level: "B", kind: "twister" },
  { text: "Tres tristes tigres comen trigo.", level: "C", kind: "twister" },
  { text: "Erre con erre, guitarra.", level: "C", kind: "twister" },
  { text: "El niño sueña con una piña.", level: "B", kind: "twister" },
  { text: "Juan juega con Jorge en el jardín.", level: "B", kind: "twister" },
  { text: "Mi mamá me mima mucho.", level: "A", kind: "twister" },
  { text: "Pablo clava un clavo.", level: "B", kind: "twister" },
  { text: "Compré pocas copas.", level: "B", kind: "twister" },
  { text: "Papá toma una papa.", level: "A", kind: "twister" },
  { text: "Hablo ahora, y ayer habló él.", level: "C", kind: "twister" },
];

/** A random Spanish phrase not said recently (levels A and B first while their level is unknown). */
export function pickPhraseEs(opts: { recent?: string[] } = {}) {
  const recent = new Set(opts.recent ?? []);
  let pool = PHRASES_ES.filter((p) => !recent.has(p.text) && p.level !== "C");
  if (!pool.length || Math.random() < 0.2) pool = PHRASES_ES.filter((p) => !recent.has(p.text));
  if (!pool.length) pool = PHRASES_ES;
  return pool[Math.floor(Math.random() * pool.length)]!;
}
