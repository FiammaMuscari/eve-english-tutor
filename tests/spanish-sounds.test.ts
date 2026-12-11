import { describe, expect, it } from "vitest";
import { spanishSounds, wordSounds } from "../agent/lib/spanish-sounds";

describe("Spanish letters to sounds, for the Spanish voice", () => {
  it.each([
    ["hola", "ˈola"],
    ["como", "komo"], // a little word: unstressed
    ["cómo", "kˈomo"],
    ["estás", "estˈas"],
    ["gracias", "ɡɾˈasjas"],
    ["bueno", "bwˈeno"],
    ["bien", "bjˈen"],
    ["trabajo", "tɾaβˈaxo"],
    ["cocina", "kosˈina"],
    ["queso", "kˈeso"],
    ["guitarra", "ɡitˈara"],
    ["gente", "xˈente"],
    ["llamar", "ʝamˈaɾ"],
    ["año", "ˈaɲo"],
    ["perro", "pˈero"],
    ["rápido", "rˈapiðo"],
    ["ciudad", "sjuðˈað"],
    ["hoy", "ˈoi"],
    ["yo", "ʝˈo"],
    ["mucho", "mˈuʧo"],
    ["zapato", "sapˈato"],
    ["inglés", "inɡlˈes"],
    ["verdad", "beɾdˈað"],
  ])("%s → %s", (word, sounds) => {
    expect(wordSounds(word)).toBe(sounds);
  });

  it("keeps the pauses, drops the opening marks and says small numbers", () => {
    expect(spanishSounds("¡Hola! ¿Cómo estás hoy?")).toBe("ˈola! kˈomo estˈas ˈoi?");
    expect(spanishSounds("Tengo 2 perros, y tú…")).toBe("tˈenɡo dˈos pˈeros, i tˈu,");
  });
});
