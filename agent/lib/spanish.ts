/** Small models often forget the opening ¿ and ¡ of Spanish: add them to each sentence that lacks one. */
export function spanishMarks(text: string) {
  return text
    .split(/(?<=[.!?…])\s+/)
    .map((sentence) => {
      const end = sentence.trimEnd().at(-1);
      const open = end === "?" ? "¿" : end === "!" ? "¡" : "";
      if (!open || sentence.includes(open)) return sentence;
      // after a lead-in like "Pregunta rápida:" the question starts after the colon
      const colon = sentence.lastIndexOf(": ");
      return colon >= 0 ? `${sentence.slice(0, colon + 2)}${open}${sentence.slice(colon + 2)}` : `${open}${sentence}`;
    })
    .join(" ");
}
