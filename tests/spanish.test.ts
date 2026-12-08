import { describe, expect, it } from "vitest";
import { spanishMarks } from "../agent/lib/spanish";

describe("spanishMarks: opening ¿ and ¡ for translations", () => {
  it.each([
    ["Qué hiciste hoy?", "¿Qué hiciste hoy?"],
    ["No puede ser!", "¡No puede ser!"],
    ["Hola. Cómo estás?", "Hola. ¿Cómo estás?"],
    ["Eso suena genial! Qué más hiciste?", "¡Eso suena genial! ¿Qué más hiciste?"],
    ["Una pregunta rápida: qué desayunaste?", "Una pregunta rápida: ¿qué desayunaste?"],
    ["Imagínate: me desperté temprano.", "Imagínate: me desperté temprano."],
  ])("%j → %j", (input, expected) => {
    expect(spanishMarks(input)).toBe(expected);
  });

  it("leaves sentences that already have their marks alone", () => {
    const ok = "¡No puede ser! ¿Dónde fuiste el verano pasado?";
    expect(spanishMarks(ok)).toBe(ok);
  });

  it("is idempotent", () => {
    const once = spanishMarks("Genial! Y tú? Me encanta.");
    expect(spanishMarks(once)).toBe(once);
  });

  it("keeps plain statements and empty text as they are", () => {
    expect(spanishMarks("Me encanta viajar en tren.")).toBe("Me encanta viajar en tren.");
    expect(spanishMarks("")).toBe("");
  });
});
