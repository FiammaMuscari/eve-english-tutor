import { expect, test } from "./fixtures";

/**
 * Checks against a real deployment (E2E_BASE_URL), with the real server: no mocks.
 * Run after every deploy and every night, in every browser and device of the config.
 */
test.skip(!process.env.E2E_BASE_URL, "Set E2E_BASE_URL to check a deployment");

test("the server is up and answers the app's calls", async ({ request }) => {
  expect((await request.get("/eve/v1/health")).ok()).toBe(true);
  const voice = await (await request.get("/eve/v1/flamingo/voice-status")).json();
  expect(voice.tts).toBe(true);
  const progress = await (await request.get("/eve/v1/flamingo/progress")).json();
  expect(progress).toHaveProperty("english.needs");
  expect(progress).toHaveProperty("level");
});

test("the server speaks: Kokoro streams a WAV clip", async ({ request, browserName }) => {
  test.skip(browserName !== "chromium", "one browser is enough for a server check");
  test.setTimeout(90_000); // the first clip after a deploy loads the voice model
  const res = await request.post("/eve/v1/flamingo/tts-stream", {
    data: { parts: ["Hello there."], voice: "af_heart", speed: 1 },
    timeout: 80_000,
  });
  expect(res.ok()).toBe(true);
  const body = await res.body();
  // Frames: a 4-byte length, then a WAV file.
  expect(body.length).toBeGreaterThan(1000);
  expect(body.subarray(4, 8).toString("ascii")).toBe("RIFF");
});

test("the app opens without errors", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start talking with Flamingo" })).toBeVisible();
  await page.getByRole("button", { name: "Mi progreso" }).click();
  await expect(page.getByText(/Práctica: nivel \d+/)).toBeVisible();
});
