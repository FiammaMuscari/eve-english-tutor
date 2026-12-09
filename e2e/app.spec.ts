import { MEASURED, NEW_LEARNER, expect, fakeMic, fakeSpeaker, mockApi, plays, quiet, test } from "./fixtures";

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

test("a miss keeps the screen still, and tapping the red words says the whole phrase", async ({ page }) => {
  await mockApi(page);
  await fakeSpeaker(page);
  await fakeMic(page, "Good night"); // the phrase is "Good morning": a miss
  const sessions: string[] = [];
  page.on("request", (r) => r.url().includes("/eve/v1/session") && r.method() === "POST" && sessions.push(r.url()));
  await page.goto("/");
  await page.getByText("Pronunciar", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();

  const red = page.locator(".attempt .w.bad");
  await expect(red).toHaveText("morning", { timeout: 15_000 });
  await expect(page.locator(".coach-note")).toHaveText(""); // no reply text pushing the phrase around
  await expect(page.locator(".sheet")).toHaveCount(0); // no tip panel
  const before = await plays(page);
  await red.click();
  await expect.poll(() => plays(page)).toBeGreaterThan(before); // Flamingo says it again
  await expect(page.locator(".sheet")).toHaveCount(0);
  const sent = sessions.filter((u) => !/prewarm/.test(u));
  expect(sent.length, "a miss in practice never goes to the model").toBeLessThanOrEqual(1);
});

test("the bottom menu stays on screen, even with a panel open", async ({ page }) => {
  await mockApi(page);
  await quiet(page);
  await fakeMic(page, "Good morning");
  await page.goto("/");
  await page.getByText("Pronunciar", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  const dock = page.locator(".dock");
  await expect(dock).toBeVisible();
  // every button fits inside the dock, even on a 320px-wide iPhone SE (none cut off at the edges)
  const dockBox = (await dock.boundingBox())!;
  for (const b of await dock.locator("button").all()) {
    const bb = (await b.boundingBox())!;
    expect(bb.x, "button starts inside the dock").toBeGreaterThanOrEqual(dockBox.x - 1);
    expect(bb.x + bb.width, "button ends inside the dock").toBeLessThanOrEqual(dockBox.x + dockBox.width + 1);
  }
  await page.locator(".dock").getByText("Chat").click();
  await expect(page.locator(".sheet.history")).toBeVisible();
  const box = (await dock.boundingBox())!;
  const height = page.viewportSize()!.height;
  expect(box.y + box.height, "the dock's bottom edge is inside the screen").toBeLessThanOrEqual(height + 1);
  expect(box.y).toBeGreaterThan(0);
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

  test("going back to it shows the last numbers at once, no reload", async ({ page }) => {
    await mockApi(page, MEASURED);
    await page.goto("/");
    await page.getByRole("button", { name: "Mi progreso" }).click();
    await expect(page.getByText("Nivel 4")).toBeVisible();
    await page.getByRole("button", { name: "Hablar" }).click();
    // The server is slow now: the dashboard must not wait for it.
    await page.route("**/eve/v1/flamingo/progress", async (route) => {
      await new Promise((r) => setTimeout(r, 4000));
      await route.fulfill({ json: MEASURED });
    });
    await page.getByRole("button", { name: "Mi progreso" }).click();
    await expect(page.getByText("Nivel 4")).toBeVisible({ timeout: 500 });
    // No loading placeholder instead of the dashboard.
    await expect(page.locator("p.muted", { hasText: /^…$/ })).toHaveCount(0);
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
  test("has a manifest with the app icons", async ({ page, request }) => {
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
