import { describe, expect, it } from "vitest";
import { isMobile } from "../web/device";
import { recognitionMessage } from "../web/voice";

describe("speech recognition errors", () => {
  it("explains a blocked mic", () => {
    expect(recognitionMessage("not-allowed")).toMatch(/bloqueado/);
    expect(recognitionMessage("service-not-allowed")).toMatch(/bloqueado/);
  });

  it("explains a busy or missing mic and a missing connection", () => {
    expect(recognitionMessage("audio-capture")).toMatch(/micrófono/);
    expect(recognitionMessage("network")).toMatch(/internet/);
  });

  it("still says something for unknown errors", () => {
    expect(recognitionMessage("bad-grammar")).toBe("Reconocimiento de voz: bad-grammar");
  });
});

describe("device", () => {
  it("is not a phone under Node (tests and CI)", () => {
    expect(isMobile).toBe(false);
  });
});
