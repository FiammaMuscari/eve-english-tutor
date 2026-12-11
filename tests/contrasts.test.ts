import { describe, expect, it } from "vitest";
import { confusion } from "../web/contrasts";
import { compare } from "../web/practice";

describe("confusion: the Spanish-speaker sound contrasts", () => {
  it.each([
    ["ship", "sheep", "i-ee", /corta/],
    ["sheep", "ship", "i-ee", /estira/],
    ["these", "this", "i-ee", /estira/],
    ["very", "berry", "b-v", /dientes/],
    ["best", "vest", "b-v", /labios/],
    ["van", "ban", "b-v", /dientes/],
    ["shop", "chop", "sh-ch", /shhh/],
    ["watch", "wash", "sh-ch", /golpe/],
    ["chair", "share", "sh-ch", /golpe/],
    ["yet", "jet", "y-j", /suave/],
    ["jam", "yam", "y-j", /con voz/],
    ["three", "tree", "th", /sopla/],
    ["think", "sink", "th", /sopla/],
    ["they", "day", "th", /con voz/],
    ["three", "tre", "th", /sopla/],
    ["eyes", "ice", "s-z", /vibra/],
    ["price", "prize", "s-z", /solo aire/],
    ["zip", "sip", "s-z", /vibra/],
    ["hand", "and", "h", /aire suave/],
    ["eat", "heat", "h", /directo/],
    ["school", "eschool", "e-s", /«e» al principio/],
    ["state", "estate", "e-s", /«e» al principio/],
    ["worked", "work", "ed", /«t» pegada/],
    ["played", "play", "ed", /«d» pegada/],
    ["wanted", "want", "ed", /«id»/],
    ["stopped", "stop", "ed", /«t» pegada/],
    ["cut", "cat", "vowel", /breve y relajada/],
    ["cat", "cut", "vowel", /abre bien/],
    ["hot", "hat", "vowel", /redonda/],
    ["bed", "bad", "vowel", /«e» corta/],
  ])("%s heard as %s → %s", (target, heard, id, tip) => {
    const c = confusion(target, heard);
    expect(c?.id).toBe(id);
    expect(c?.tip).toMatch(tip);
    expect(c?.tip).toContain(`«${target}»`);
  });

  it.each([
    ["ship", "ship"],
    ["ship", "boat"],
    ["then", "than"],
    ["put", "pat"],
    ["came", "come"],
    ["for", "far"],
    ["was", "wos"],
    ["head", "hid"],
    ["coffee", "cofe"],
    ["the", "a"],
    ["", "sheep"],
  ])("%s heard as %s is not a known contrast", (target, heard) => {
    expect(confusion(target, heard)).toBeNull();
  });

  it("never quotes a rude word back", () => {
    const c = confusion("sheet", "shit");
    expect(c?.id).toBe("i-ee");
    expect(c?.tip).not.toMatch(/shit/);
  });

  it("keeps every tip to one short line", () => {
    for (const [t, h] of [["ship", "sheep"], ["very", "berry"], ["worked", "work"], ["school", "eschool"], ["three", "tree"]])
      expect(confusion(t!, h!)!.tip.length).toBeLessThan(90);
  });
});

describe("compare: finds the word that came out as another", () => {
  const heard = (text: string) => ({ text, words: text.split(" ").map((word) => ({ word, probability: 0.9 })) });

  it("pairs a missed word with what was heard in its place", () => {
    const a = compare("Sit in the seat, don't eat the sheet.", heard("seat in the seat don't eat the sheet"));
    expect(a.marks[0]).toBe(0.65); // said with an accent: amber, it counts
    expect(a.confusions).toEqual([expect.objectContaining({ index: 0, id: "i-ee", target: "sit", heard: "seat" })]);
  });

  it("finds several, in order, and none when all was said", () => {
    const a = compare("Very well, I'll visit the village.", heard("berry well I'll visit the billage"));
    expect(a.confusions?.map((c) => c.index)).toEqual([0, 5]);
    expect(compare("Very well.", heard("very well")).confusions).toBeUndefined();
  });

  it("says nothing when the words in between don't line up one to one", () => {
    const a = compare("I think it's three o'clock.", heard("I it's o'clock"));
    expect(a.confusions).toBeUndefined();
  });

  it("works with the literal ear too", () => {
    const a = compare("I think it's three o'clock.", { text: "i tink its tre oclock", literal: true });
    expect(a.confusions?.map((c) => c.id)).toEqual(["th", "th"]);
  });
});
