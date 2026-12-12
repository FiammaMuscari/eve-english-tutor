import path from "node:path";
import { expect, mockApi, quiet, test } from "./fixtures";

/**
 * The literal ear for real: wav2vec2 downloads from Hugging Face (~90 MB, cached after) and runs
 * in the page. Chrome's fake mic plays Flamingo's own voice saying "tree" instead of "three":
 * Chrome's recognizer would fix that; the literal ear must catch it.
 */
const clip = path.resolve("e2e/audio/see-you-at-tree-oclock.wav");

test.use({
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${clip}`],
  },
  permissions: ["microphone"],
});

test("Pronunciar hears what you really said: tree, not three", async ({ page, browserName }, info) => {
  test.skip(info.project.name !== "chrome", "Chrome's fake mic plays a file; one browser is enough");
  test.setTimeout(240_000);
  await mockApi(page);
  await page.unroute(/huggingface\.co|hf\.co/);
  await page.route("**/eve/v1/flamingo/phrase", (route) =>
    route.fulfill({ json: { text: "See you at three o'clock.", meaning: "Nos vemos a las tres." } }),
  );
  await quiet(page);
  // We open and close the mic ourselves: the fake mic loops the clip with no real pauses.
  await page.addInitScript(() => localStorage.setItem("flamingo.handsFree", "false"));
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await expect(page.locator(".phrase", { hasText: "three" }).first()).toBeVisible();
  // The one-time download, then the mic listens with the literal ear.
  await expect(page.getByText(/Getting the precise ear ready/)).toHaveCount(0, { timeout: 200_000 });
  const mic = page.locator("button.mic");
  await mic.click();
  await expect(page.locator("button.mic.on")).toBeVisible();
  // The clip loops every ~5 s: 10 s holds at least one whole "see you at tree o'clock".
  await page.waitForTimeout(10_000);
  await mic.click();
  const heard = page.locator(".heard-literal");
  await expect(heard).toBeVisible({ timeout: 30_000 });
  // It spells what it heard ("trio clock"), never the "three" Chrome would have guessed.
  await expect(heard).toContainText(/se you at/);
  await expect(heard).not.toContainText(/three/);
  expect(browserName).toBe("chromium");
  // "three" is marked as not quite right; "see", "you", "at" are fine.
  await expect(page.locator(".attempt .w", { hasText: /^three$/ })).not.toHaveClass(/good/);
  await expect(page.locator(".attempt .w", { hasText: /^you$/ })).toHaveClass(/good/);
});
