import { MEASURED, NEW_LEARNER, expect, fakeMic, mockApi, quiet, test } from "./fixtures";

test.describe("start screen", () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
  });

  test("shows Flamingo, the topics and the settings", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Flamingo" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Start talking with Flamingo" })).toBeVisible();
    for (const topic of ["Libre", "Pronunciar", "Charla", "Trabajo", "Viajes", "Comida"])
      await expect(page.getByText(topic, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sonido y ajustes" })).toBeVisible();
  });

  test("fits the screen: nothing sticks out sideways", async ({ page }) => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("buttons look the same everywhere: see-through tint, border of the same color", async ({ page }) => {
    const style = await page.getByRole("button", { name: "Sonido y ajustes" }).evaluate((el) => {
      const c = getComputedStyle(el);
      return { bg: c.backgroundColor, border: c.borderTopColor, width: c.borderTopWidth, shadow: c.boxShadow };
    });
    const rgba = (s: string) => s.match(/[\d.]+/g)!.map(Number);
    const [r, g, b, a] = rgba(style.bg);
    const [br, bg, bb, ba] = rgba(style.border);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(0.3); // a light tint, not a solid fill
    expect([br, bg, bb]).toEqual([r, g, b]); // the border is the same color
    expect(ba).toBeGreaterThan(a!);
    expect(style.width).toBe("1px");
    expect(style.shadow).toBe("none");
  });

  test("opens the sound settings", async ({ page }) => {
    await page.getByRole("button", { name: "Sonido y ajustes" }).click();
    await expect(page.getByText("Flamingo habla en voz alta")).toBeVisible();
    await expect(page.getByRole("group", { name: "Tipo de voz" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Probar la voz/ })).toBeVisible();
  });
});

test.describe("pronunciation practice with the mic", () => {
  test("hears a phrase the phone never marked final (Android)", async ({ page }) => {
    await mockApi(page);
    await quiet(page);
    await fakeMic(page, "Good morning");
    await page.goto("/");
    await page.getByText("Pronunciar", { exact: true }).click();
    await page.getByRole("button", { name: /Flamingo/ }).first().click();
    await expect(page.getByText(/Nice!|Great job!|Spot on!|Nailed it!|Awesome!|Love it!|Smooth!/)).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("I didn't catch that")).toHaveCount(0);
  });

  test("hears a phrase marked final (desktop, Safari)", async ({ page }) => {
    await mockApi(page);
    await quiet(page);
    await fakeMic(page, "Good morning", { final: true });
    await page.goto("/");
    await page.getByText("Pronunciar", { exact: true }).click();
    await page.getByRole("button", { name: /Flamingo/ }).first().click();
    await expect(page.getByText(/Nice!|Great job!|Spot on!|Nailed it!|Awesome!|Love it!|Smooth!/)).toBeVisible({
      timeout: 15_000,
    });
  });
});

test("explains what to do in a browser that can't recognize speech (Firefox)", async ({ page }) => {
  await mockApi(page);
  await quiet(page);
  await page.addInitScript(() => {
    delete (window as { SpeechRecognition?: unknown }).SpeechRecognition;
    delete (window as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  });
  await page.goto("/");
  await page.getByText("Pronunciar", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await expect(page.getByText(/Este navegador no reconoce la voz/)).toBeVisible({ timeout: 15_000 });
});

test.describe("progress", () => {
  test("shows the measured English level and how it's calculated", async ({ page }) => {
    await mockApi(page, MEASURED);
    await page.goto("/");
    await page.getByRole("button", { name: "Mi progreso" }).click();
    await expect(page.getByText("Nivel 4")).toBeVisible();
    const level = page.getByRole("button", { name: /inglés estimado/ });
    await expect(level).toContainText("B1");
    await expect(level).toContainText("confianza media");
    await level.click();
    await expect(page.getByText("Largo de tus frases")).toBeVisible();
    await expect(page.getByText("11.2 palabras por turno")).toBeVisible();
  });

  test("says how much more to speak before measuring", async ({ page }) => {
    await mockApi(page, NEW_LEARNER);
    await page.goto("/");
    await page.getByRole("button", { name: "Mi progreso" }).click();
    await expect(page.getByText(/Midiendo tu inglés: habla 3 frases más/)).toBeVisible();
  });

  test("refreshes by itself when new progress arrives", async ({ page }) => {
    let progress: object = NEW_LEARNER;
    await mockApi(page, progress);
    await page.route("**/eve/v1/flamingo/progress", (route) => route.fulfill({ json: progress }));
    await page.clock.install();
    await page.goto("/");
    await page.getByRole("button", { name: "Mi progreso" }).click();
    await expect(page.getByText(/Midiendo tu inglés/)).toBeVisible();
    progress = MEASURED;
    await page.clock.runFor(9_000);
    await expect(page.getByRole("button", { name: /inglés estimado/ })).toContainText("B1");
  });
});

test.describe("installable app (PWA)", () => {
  test("has a manifest with the toucan icons", async ({ page, request }) => {
    await mockApi(page);
    await page.goto("/");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    const manifest = await (await request.get(href!)).json();
    expect(manifest.display).toBe("standalone");
    for (const icon of manifest.icons) {
      const res = await request.get(icon.src);
      expect(res.ok(), icon.src).toBe(true);
    }
    const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
    expect((await request.get(apple!)).ok()).toBe(true);
  });
});
