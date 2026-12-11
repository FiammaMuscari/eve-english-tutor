import { describe, expect, it } from "vitest";
import { PHRASES_ES, pickPhraseEs } from "../agent/lib/phrases-es";
import { confusion } from "../web/contrasts";
import { compare } from "../web/practice";

const said = (target: string, text: string) => compare(target, { text, language: "es" }, "es");

describe("Pronunciar in Spanish (for English speakers)", () => {
  it("has a healthy phrase bank, with English meanings for the expressions", () => {
    expect(PHRASES_ES.length).toBeGreaterThan(30);
    expect(new Set(PHRASES_ES.map((p) => p.text)).size).toBe(PHRASES_ES.length);
    for (const p of PHRASES_ES) if (p.kind === "idiom") expect(p.meaning, p.text).toMatch(/^[a-z' ,?]+$/i);
    for (let i = 0; i < 30; i++) expect(pickPhraseEs({ recent: [PHRASES_ES[0]!.text] }).text).not.toBe(PHRASES_ES[0]!.text);
  });

  it("scores a Spanish attempt word by word, punctuation and case aside", () => {
    expect(said("El perro de Rosa corre rápido.", "el perro de rosa corre rápido").marks.every((m) => m !== null)).toBe(true);
    expect(said("¿Dónde pusiste las llaves?", "donde pusiste las llaves").marks.every((m) => m !== null)).toBe(true);
  });

  it("a missing accent mark is never a miss (listeners often drop it from a stress said right)", () => {
    const a = said("Hablo ahora, y ayer habló él.", "hablo ahora y ayer hablo el");
    expect(a.marks.every((m) => m !== null)).toBe(true);
  });

  it("a real sound swap is still caught", () => {
    const a = said("Pero el perro no para.", "pero el pero no para");
    expect(a.marks[2]).toBeNull();
    expect(a.confusions?.[0]).toMatchObject({ id: "es-rr", target: "perro", heard: "pero" });
  });

  it.each([
    ["perro", "pero", "es-rr", /roll the rr/],
    ["pero", "perro", "es-rr", /one quick tap/],
    ["año", "ano", "es-ñ", /canyon/],
    ["papá", "papa", "es-stress", /accent mark/],
    ["llama", "lama", "es-ll", /"yes"/],
    ["piso", "peso", "es-vowel", /pure "i"/],
  ])("%s heard as %s → %s", (target, heard, id, tip) => {
    const c = confusion(target, heard, "es");
    expect(c?.id).toBe(id);
    expect(c?.tip).toMatch(tip);
  });

  it("never quotes a rude word back", () => {
    expect(confusion("año", "ano", "es")?.tip).not.toMatch(/"ano"/);
  });

  it("English practice is unchanged", () => {
    expect(compare("The ship is big.", { text: "the sheep is big" }).confusions?.[0]?.id).toBe("i-ee");
  });
});
