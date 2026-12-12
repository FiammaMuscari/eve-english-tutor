import { MEASURED, NEW_LEARNER, expect, fakeMic, fakeSpeaker, mockApi, plays, quiet, test } from "./fixtures";

test.describe("start screen", () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
  });

  test("shows Flamingo, the topics and the settings", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Flamingo" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Start talking with Flamingo" })).toBeVisible();
    for (const topic of ["Free talk", "Pronounce", "Small talk", "Work"])
      await expect(page.getByText(topic, { exact: true })).toBeVisible();
    await expect(page.locator(".topics .topic")).toHaveCount(4); // few ways in, on purpose
    await expect(page.getByRole("button", { name: "Sound & settings" })).toBeVisible();
  });

  test("fits the screen: nothing sticks out sideways", async ({ page }) => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("buttons look the same everywhere: see-through tint, border of the same color", async ({ page }) => {
    const style = await page.getByRole("button", { name: "Sound & settings" }).evaluate((el) => {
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
    await page.getByRole("button", { name: "Sound & settings" }).click();
    await expect(page.getByText("Flamingo speaks out loud")).toBeVisible();
    await expect(page.getByRole("group", { name: "Voice type" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Try the voice/ })).toBeVisible();
  });
});

test.describe("pronunciation practice with the mic", () => {
  test("hears a phrase the phone never marked final (Android)", async ({ page }) => {
    await mockApi(page);
    await quiet(page);
    await fakeMic(page, "Good morning");
    await page.goto("/");
    await page.getByText("Pronounce", { exact: true }).click();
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
    await page.getByText("Pronounce", { exact: true }).click();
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
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();

  const red = page.locator(".attempt .w.bad");
  await expect(red).toHaveText("morning", { timeout: 15_000 });
  await expect(page.locator(".coach-note")).toHaveText(""); // no reply text pushing the phrase around
  await expect(page.locator(".sheet")).toHaveCount(0); // no tip panel
  const before = await plays(page);
  await red.click();
  await expect.poll(() => plays(page)).toBeGreaterThan(before); // Flamingo says it again
  await expect(page.locator(".sheet")).toHaveCount(0);
  // You listened to try again: the mic opens by itself once Flamingo has said it.
  await expect(page.locator("button.mic.on")).toBeVisible({ timeout: 10_000 });
  const sent = sessions.filter((u) => !/prewarm/.test(u));
  expect(sent.length, "a miss in practice never goes to the model").toBeLessThanOrEqual(1);
});

test("the phrase's own speaker button also opens the mic after saying it", async ({ page }) => {
  await mockApi(page);
  await fakeSpeaker(page);
  await fakeMic(page, "Good night"); // a miss: the phrase stays
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await expect(page.locator(".attempt .w.bad")).toHaveText("morning", { timeout: 15_000 });
  await expect(page.locator("button.mic.on")).toHaveCount(0);
  const before = await plays(page);
  await page.getByRole("button", { name: "Hear the phrase" }).click();
  await expect.poll(() => plays(page)).toBeGreaterThan(before);
  await expect(page.locator("button.mic.on")).toBeVisible({ timeout: 10_000 });
});

for (const scheme of ["light", "dark"] as const)
  test(`everything fits the screen and nothing is covered (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript((t) => localStorage.setItem("flamingo.theme", t), scheme);
    await mockApi(page);
    await quiet(page);
    await page.addInitScript(() => localStorage.setItem("flamingo.handsFree", "false"));
    await fakeMic(page, "Good night");
    await page.goto("/");
    const screen = page.viewportSize()!;
    const inside = async (locator: ReturnType<typeof page.locator>, what: string) => {
      const box = (await locator.boundingBox())!;
      expect(box, what).toBeTruthy();
      expect(box.x, `${what}: left edge`).toBeGreaterThanOrEqual(-1);
      expect(box.y, `${what}: top edge`).toBeGreaterThanOrEqual(-1);
      expect(box.x + box.width, `${what}: right edge`).toBeLessThanOrEqual(screen.width + 1);
      expect(box.y + box.height, `${what}: bottom edge`).toBeLessThanOrEqual(screen.height + 1);
      return box;
    };
    // Start screen: Flamingo, the four topics and the settings button, all on screen without scrolling.
    await inside(page.getByRole("button", { name: "Start talking with Flamingo" }), "Flamingo");
    for (const topic of await page.locator(".topics .topic").all()) await inside(topic, "a topic");
    await inside(page.getByRole("button", { name: "Sound & settings" }), "the settings button");

    // Practice, after a miss (the fullest this screen gets): phrase, Flamingo, your line and the dock.
    await page.getByText("Pronounce", { exact: true }).click();
    await page.getByRole("button", { name: /Flamingo/ }).first().click();
    await expect(page.locator(".phrase").first()).toBeVisible();
    await page.locator("button.mic").click();
    await expect(page.locator(".my-line")).toContainText("Good night"); // heard: now stop and score it
    await page.locator("button.mic").click();
    await expect(page.locator(".attempt .w.bad")).toBeVisible({ timeout: 15_000 });
    const phrase = await inside(page.locator(".practice .phrase"), "the phrase");
    const orb = await inside(page.locator(".orb"), "Flamingo");
    const line = await inside(page.locator(".my-line"), "your line");
    const dock = await inside(page.locator(".dock"), "the dock");
    for (const button of await page.locator(".dock button").all()) await inside(button, "a dock button");
    expect(orb.width, "Flamingo is still a comfortable tap").toBeGreaterThanOrEqual(90);
    expect(phrase.y + phrase.height, "the phrase ends above Flamingo").toBeLessThanOrEqual(orb.y + 12);
    expect(orb.y + orb.height, "Flamingo ends above your line").toBeLessThanOrEqual(line.y + 12);
    expect(line.y + line.height, "your line ends above the dock").toBeLessThanOrEqual(dock.y + 4);
    // An error is a toast: on screen, never under the dock, never over the topic badge.
    const toast = page.locator(".toasts > *").first();
    if (await toast.count()) {
      const box = await inside(toast, "the toast");
      const badge = (await page.locator(".topic-badge").boundingBox())!;
      expect(box.y, "the toast sits below the topic badge").toBeGreaterThanOrEqual(badge.y + badge.height);
      expect(box.y + box.height).toBeLessThanOrEqual(dock.y);
      if (scheme === "dark") {
        // Dark mode: a dark box with light text, not the light-mode pink one.
        const bg = await toast.evaluate((el) => getComputedStyle(el).backgroundColor);
        const [r, g, b] = bg.match(/[\d.]+/g)!.map(Number);
        expect(r! + g! + b!, `toast background ${bg}`).toBeLessThan(330);
      }
    }
  });

test("with words to review on screen, your scored phrase still sits above the dock", async ({ page }) => {
  await mockApi(page);
  await quiet(page);
  await page.addInitScript(() => localStorage.setItem("flamingo.handsFree", "false"));
  await page.route("**/eve/v1/flamingo/phrase", (route) =>
    route.fulfill({ json: { text: "The ship is full of sheep.", kind: "twister", level: "A" } }),
  );
  await fakeMic(page, "The sheep is full of sheep"); // 5 of 6 words: a pass, with "ship" to review
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await page.locator("button.mic").click();
  await expect(page.locator(".my-line")).toContainText("sheep");
  await page.locator("button.mic").click();
  await expect(page.locator(".review-word")).toHaveText(/ship/, { timeout: 15_000 });
  const line = (await page.locator(".my-line").boundingBox())!;
  const dock = (await page.locator(".dock").boundingBox())!;
  const orb = (await page.locator(".orb").boundingBox())!;
  expect(line.y + line.height, "your line ends above the dock").toBeLessThanOrEqual(dock.y + 4);
  expect(orb.y + orb.height, "Flamingo ends above your line").toBeLessThanOrEqual(line.y + 12);
  expect(orb.width).toBeGreaterThanOrEqual(68);
});

test("Pronunciar's Chat popup lists the phrases you tried, each with a button to hear it again", async ({ page }) => {
  await mockApi(page);
  await fakeSpeaker(page);
  await page.addInitScript(() => localStorage.setItem("flamingo.handsFree", "false"));
  await fakeMic(page, "Good night"); // a miss on "Good morning"
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await page.locator(".dock").getByText("Chat").click();
  await expect(page.getByText(/The phrases you practice show up here/)).toBeVisible();
  await page.locator(".scrim").click({ position: { x: 5, y: 5 } });
  await page.locator("button.mic").click();
  await expect(page.locator(".my-line")).toContainText("Good night");
  await page.locator("button.mic").click();
  await expect(page.locator(".attempt .w.bad").first()).toBeVisible({ timeout: 15_000 });
  await page.locator(".dock").getByText("Chat").click();
  const row = page.locator(".sheet.history .bubble.practiced");
  await expect(row).toHaveCount(1);
  await expect(row.locator(".w.bad")).toHaveText("morning");
  const before = await plays(page);
  await row.getByRole("button", { name: "Listen: Good morning" }).click();
  await expect.poll(() => plays(page)).toBeGreaterThan(before);
});

test("the Chat popup keeps the latest 20 practices, newest at the bottom, scrolled there", async ({ page }) => {
  await mockApi(page);
  await quiet(page);
  await page.addInitScript(() => localStorage.setItem("flamingo.handsFree", "false"));
  // 23 phrases, each with its own word (digits would be spelled out on screen).
  const WORDS = "apple banana cherry dragon eagle falcon garden harbor island jungle kettle lemon mango nectar orange pepper quartz river salmon tiger umbrella violet walnut".split(" ");
  let n = 0;
  await page.route("**/eve/v1/flamingo/phrase", (route) => route.fulfill({ json: { text: `Say ${WORDS[n++ % WORDS.length]}`, kind: "everyday", level: "A" } }));
  await fakeMic(page, "Say", { always: true });
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  for (let i = 0; i < 23; i++) {
    await expect(page.locator(".phrase").first()).toContainText("Say");
    await page.locator("button.mic").click();
    await expect(page.locator(".my-line")).toContainText("Say");
    await page.locator("button.mic").click();
    await expect(page.locator(".attempt").first()).toBeVisible({ timeout: 15_000 });
    await page.locator(".dock").getByText("Next").click();
  }
  await page.locator(".dock").getByText("Chat").click();
  const rows = page.locator(".sheet.history .bubble.practiced");
  await expect(rows).toHaveCount(20);
  const texts = await rows.allInnerTexts();
  const nums = texts.map((t) => WORDS.findIndex((w) => t.includes(w)));
  expect(nums.join(","), "oldest on top, newest at the bottom").toBe([...nums].sort((a, b) => a - b).join(","));
  expect(nums.at(-1)! - nums[0]!).toBe(19);
  const at = await page.locator(".sheet.history").evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
  expect(at, "opened at the bottom").toBeLessThan(4);
});

test("a word that came out as another one gets a tip about that sound", async ({ page }) => {
  await mockApi(page);
  await fakeSpeaker(page);
  await page.route("**/eve/v1/flamingo/phrase", (route) =>
    route.fulfill({ json: { text: "The ship is big", kind: "twister", level: "A" } }),
  );
  await fakeMic(page, "The sheep is big");
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await expect(page.locator(".attempt .w.ok")).toHaveText("ship", { timeout: 15_000 }); // said with an accent: amber, it counts
  await expect(page.locator(".confusion")).toHaveText(/«ship» sonó como «sheep»: su i es corta/);
});

test("tapping Flamingo says the phrase again and never records", async ({ page }) => {
  await mockApi(page);
  await fakeSpeaker(page);
  await page.addInitScript(() => localStorage.setItem("flamingo.handsFree", "false"));
  await fakeMic(page, "Good morning");
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await expect(page.locator(".phrase", { hasText: "Good morning" }).first()).toBeVisible();
  await expect.poll(() => plays(page)).toBeGreaterThan(0);
  const before = await plays(page);
  await page.getByRole("button", { name: "Hear Flamingo again" }).click();
  await expect.poll(() => plays(page)).toBeGreaterThan(before);
  await page.waitForTimeout(2500); // longer than the gap before the mic opens by itself
  await expect(page.locator("button.mic.on")).toHaveCount(0);
});

test("Pronounce: Flamingo speaks first (a short line, then the phrase), then the mic opens", async ({ page }) => {
  await mockApi(page);
  await fakeSpeaker(page);
  await fakeMic(page, "Good morning");
  const made: string[][] = [];
  const recorded: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/eve/v1/flamingo/tts-stream")) made.push((r.postDataJSON() as { parts: string[] }).parts);
    if (/\/voice\/[0-9a-f]+\.wav$/.test(r.url())) recorded.push(r.url());
  });
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  // The tap is answered at once: a sign that the voice is coming, then the voice.
  await expect.poll(() => plays(page)).toBeGreaterThan(0);
  // The opening line is a recording (no waiting for the server to make it); only a phrase that
  // isn't in the phrase bank (the test's "Good morning") is made on the spot.
  expect(recorded.length).toBeGreaterThan(0);
  // (On a loaded CI machine a recording can arrive late and the line be made too: not a failure.)
  expect(made.flat()).toContain("Good morning");
  // The mic opens only after Flamingo has finished both clips.
  await expect(page.locator("button.mic.on")).toBeVisible({ timeout: 10_000 });
  expect(await plays(page)).toBeGreaterThanOrEqual(2);
  await expect(page.locator(".orb-wait")).toHaveCount(0);
});

test("every request carries this device's own learner id, the same one after a reload", async ({ page }) => {
  await mockApi(page);
  await quiet(page);
  const ids = new Set<string>();
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/eve/v1/")) ids.add(r.headers()["x-flamingo-learner"] ?? "(none)");
  });
  await page.goto("/");
  await page.getByRole("button", { name: "My progress" }).click();
  await expect(page.getByText("English B1")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "My progress" }).click();
  await expect(page.getByText("English B1")).toBeVisible();
  expect([...ids]).toHaveLength(1);
  expect([...ids][0]).toMatch(/^[A-Za-z0-9-]{16,64}$/);
});

test("signing in with Google moves this device to the account's progress, and signing out leaves it", async ({ page }) => {
  await mockApi(page);
  await quiet(page);
  const ACCOUNT = "acc0unt0-1111-4222-8333-444444444444";
  await page.route("**/eve/v1/flamingo/account", (route) => route.fulfill({ json: { googleClientId: "test.apps.googleusercontent.com" } }));
  await page.route("**/eve/v1/flamingo/sign-in", (route) => route.fulfill({ json: { learner: ACCOUNT, name: "Ana" } }));
  // Google's script, faked: its button calls the app back with a credential, like the real one.
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.google = { accounts: { id: {
        initialize(o) { window.__gsi = o; },
        renderButton(el) { const b = document.createElement("button"); b.textContent = "Continuar con Google"; b.onclick = () => window.__gsi.callback({ credential: "x".repeat(60) }); el.replaceChildren(b); },
        disableAutoSelect() {},
      } } };`,
    }),
  );
  const ids: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/eve/v1/flamingo/progress")) ids.push(r.headers()["x-flamingo-learner"] ?? "");
  });
  await page.goto("/");
  const button = page.getByRole("button", { name: "Continuar con Google" });
  await expect(button).toBeVisible();
  const box = (await button.boundingBox())!;
  expect(box.y + box.height, "the sign-in button is on screen").toBeLessThanOrEqual(page.viewportSize()!.height);
  await button.click();
  await expect(page.getByText("Hi, Ana")).toBeVisible();
  await page.getByRole("button", { name: "My progress" }).click();
  await expect(page.getByText("English B1")).toBeVisible();
  expect(ids.at(-1), "requests now carry the account's learner id").toBe(ACCOUNT);
  await page.getByRole("button", { name: "Talk" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Continuar con Google" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("flamingo.learner"))).not.toBe(ACCOUNT);
});

test("the swap turns the app round: learning Spanish has its own id, and switches back", async ({ page }) => {
  await mockApi(page);
  await quiet(page);
  const ids: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/eve/v1/flamingo/voice-status")) ids.push(r.headers()["x-flamingo-learner"] ?? "");
  });
  await page.goto("/");
  await expect(page.getByText("Pick a topic and tap Flamingo")).toBeVisible();
  await expect(page.locator(".topics .topic")).toHaveCount(4);
  await page.getByRole("button", { name: /Aprendo español/ }).click();
  // The app reloads on the Spanish side, its interface in Spanish.
  await expect(page.getByText("Elige un tema y haz clic en Flamingo")).toBeVisible();
  await expect(page.getByRole("button", { name: /Aprendo español/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".topics .topic")).toHaveCount(4);
  await page.getByRole("button", { name: "Mi progreso" }).click();
  await expect(page.locator(".hero-level")).toHaveText("Español");
  await page.getByRole("button", { name: "Hablar" }).click();
  await page.getByRole("button", { name: /I'm learning English/ }).click();
  await expect(page.getByText("Pick a topic and tap Flamingo")).toBeVisible();
  // Same device, two learners: the Spanish side is the id plus "_es".
  expect(ids.at(0)).toMatch(/^[A-Za-z0-9-]{16,64}$/);
  expect(ids.some((id) => id === `${ids[0]}_es`)).toBe(true);
  // After switching back, the next request carries the English side's id again (it can come a
  // moment after the reload on WebKit).
  await expect.poll(() => ids.at(-1)).toBe(ids[0]);
});

for (const side of ["en", "es"] as const)
  test(`the whole interface is in the language being learned (${side})`, async ({ page }) => {
    await mockApi(page);
    await quiet(page);
    await page.addInitScript((l) => {
      localStorage.setItem("flamingo.learning", l);
      localStorage.setItem("flamingo.handsFree", "false");
    }, side);
    await page.route("**/eve/v1/flamingo/account", (r) => r.fulfill({ json: { googleClientId: "" } }));
    // Interface words of the OTHER language must not show up.
    const OTHER =
      side === "en"
        ? /\b(Siguiente|Ajustes|Nueva|Sonido|Elige|Toca|Habla cuando|Escuchar|Repasa|Velocidad|Volumen|Probar|Micrófono|Manos libres|Revisar|Ritmo|Tranquilo|Cuenta|racha|claridad|correcciones|Tu práctica|Vuelven|Repite|Ver todo|Práctica|Pronunciar|Libre|Charla|Trabajo|Instalar|Tema)\b/
        : /\b(Next|Settings|Sound|Pick a topic|Tap|Listen|Speed|Volume|Microphone|Hands-free|Pace|Calm|Account|streak|clarity|corrections|Your practice|Back today|Say these|See all|Practice|Pronounce|Free talk|Small talk|Work|Install|Theme)\b/;
    const check = async (where: string) => {
      const text = (await page.locator("body").innerText()).replace(/I'm learning English|Aprendo español/g, "");
      expect(OTHER.exec(text)?.[0], `wrong language on the ${where}`).toBeUndefined();
    };
    const t = (en: string, es: string) => (side === "en" ? en : es);
    await page.goto("/");
    await check("start screen");
    await page.getByRole("button", { name: t("Sound & settings", "Sonido y ajustes") }).click();
    await check("start settings");
    await page.locator(".scrim").click({ position: { x: 5, y: 5 } });
    await page.getByText(t("Pronounce", "Pronunciar"), { exact: true }).click();
    await page.getByRole("button", { name: /Flamingo/ }).first().click();
    await expect(page.locator(".phrase").first()).toBeVisible();
    await check("practice screen");
    await page.locator(".dock").getByText("Chat").click();
    await check("chat popup");
    await page.locator(".dock").getByText(t("Settings", "Ajustes")).click();
    await check("settings popup");
    await page.locator(".scrim").click({ position: { x: 5, y: 5 } });
    await page.getByRole("button", { name: t("My progress", "Mi progreso") }).click();
    await expect(page.locator(".hero-level")).toHaveText(t("English B1", "Español"));
    await check("progress screen");
  });

test("Pronunciar in Spanish: a Spanish phrase, scored in Spanish, with a tip in English", async ({ page }) => {
  await mockApi(page);
  await fakeSpeaker(page);
  await page.addInitScript(() => {
    localStorage.setItem("flamingo.learning", "es");
    localStorage.setItem("flamingo.handsFree", "false");
  });
  await page.route("**/eve/v1/flamingo/phrase", (route) =>
    route.fulfill({ json: { text: "Pero el perro no para.", kind: "twister", level: "B" } }),
  );
  await fakeMic(page, "Pero el pero no para");
  await page.goto("/");
  await page.getByText("Pronunciar", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await expect(page.locator(".phrase", { hasText: "Pero el perro no para." }).first()).toBeVisible();
  await page.locator("button.mic").click();
  await expect(page.locator(".my-line")).toContainText("pero no para");
  await page.locator("button.mic").click();
  await expect(page.locator(".attempt .w.bad")).toHaveText("perro", { timeout: 15_000 });
  await expect(page.locator(".confusion")).toContainText("roll the rr");
});

test("Pronounce never hangs: with the server down it starts with one of the app's own phrases", async ({ page }) => {
  await mockApi(page);
  await fakeSpeaker(page);
  await page.addInitScript(() => localStorage.setItem("flamingo.handsFree", "false"));
  await page.route("**/eve/v1/flamingo/phrase", (route) => route.fulfill({ status: 503, body: "down" }));
  await page.route("**/eve/v1/flamingo/tts-stream", (route) => route.fulfill({ status: 503, body: "down" }));
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  // A phrase is on screen right away, and the practice goes on: the mic is there to tap.
  await expect(page.locator(".phrase")).toBeVisible({ timeout: 6000 });
  await expect(page.locator(".phrase")).not.toHaveText("");
  // And Flamingo says it, in its own voice: the app's own phrases are recorded.
  await expect.poll(() => plays(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  await expect(page.getByText(/Tap the mic and say it/)).toBeVisible({ timeout: 15_000 });
});

test("Flamingo still speaks after the recognizer closes by itself", async ({ page }) => {
  await mockApi(page);
  await fakeSpeaker(page);
  // A recognizer that fails as soon as it opens (no internet for it, the mic taken by a call…).
  await page.addInitScript(() => {
    class BrokenRecognition {
      onresult: unknown = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        window.setTimeout(() => {
          this.onerror?.({ error: "network" });
          this.onend?.();
        }, 100);
      }
      stop() {}
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: BrokenRecognition, webkitSpeechRecognition: BrokenRecognition });
  });
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await expect(page.locator(".phrase", { hasText: "Good morning" }).first()).toBeVisible();
  // The mic opened by itself after the phrase and closed with the error: it is shown, once.
  await expect(page.getByText(/Speech recognition needs an internet connection/)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("button.mic.on")).toHaveCount(0);
  // The app used to think the mic was still open from here on, and Flamingo never spoke again.
  const before = await plays(page);
  await page.getByRole("button", { name: "Hear Flamingo again" }).click();
  await expect.poll(() => plays(page)).toBeGreaterThan(before);
});

test("the chat is a popup: opening and closing it moves nothing on screen", async ({ page }) => {
  await mockApi(page);
  await quiet(page);
  await page.addInitScript(() => localStorage.setItem("flamingo.handsFree", "false"));
  await fakeMic(page, "Good morning");
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await expect(page.locator(".phrase", { hasText: "Good morning" }).first()).toBeVisible();
  const places = async () => {
    const boxes = [];
    for (const sel of [".orb", ".phrase", ".dock", ".topic-badge"]) boxes.push(await page.locator(sel).first().boundingBox());
    return { boxes, scroll: await page.evaluate(() => [window.scrollY, document.documentElement.scrollHeight]) };
  };
  // Let the screen settle first (the phrase card and its hint fade in).
  let before = await places();
  await expect(async () => {
    await page.waitForTimeout(400);
    const now = await places();
    const same = JSON.stringify(now) === JSON.stringify(before);
    before = now;
    expect(same).toBe(true);
  }).toPass({ timeout: 10_000 });

  for (const name of ["Chat", "Settings"]) {
    await page.locator(".dock").getByText(name).click();
    const sheet = page.locator(".sheet");
    await expect(sheet).toBeVisible();
    expect(await places(), `nothing moves with ${name} open`).toEqual(before);
    // It floats over the page, inside the screen and above the dock.
    expect(await sheet.evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
    const box = (await sheet.boundingBox())!;
    const dock = (await page.locator(".dock").boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 1);
    // A tap outside closes it.
    await page.locator(".scrim").click({ position: { x: 5, y: 5 } });
    await expect(sheet).toHaveCount(0);
    expect(await places(), `nothing moved after closing ${name}`).toEqual(before);
  }
});

test("after Flamingo speaks the mic opens by itself, waits for a voice, and can start over", async ({ page }) => {
  await mockApi(page);
  await fakeSpeaker(page);
  await page.addInitScript(() => {
    // A recognizer that never hears anything: the mic stays open, waiting.
    class Silent {
      lang = ""; continuous = false; interimResults = false; maxAlternatives = 1;
      onresult = null; onerror = null; onend: (() => void) | null = null;
      start() {}
      stop() { setTimeout(() => this.onend?.(), 0); }
      abort() { setTimeout(() => this.onend?.(), 0); }
    }
    Object.assign(window, { SpeechRecognition: Silent, webkitSpeechRecognition: Silent });
  });
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await expect(page.locator("button.mic.on")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/Speak whenever you're ready/)).toBeVisible();
  await page.getByRole("button", { name: /Again/ }).click();
  await expect(page.locator("button.mic.on")).toBeVisible();
  await expect(page.getByText(/Speak whenever you're ready/)).toBeVisible();
});

test("leaving Pronunciar after trying a phrase counts the session", async ({ page }) => {
  await mockApi(page);
  await quiet(page);
  await fakeMic(page, "Good morning");
  const ended: { topic: string; turns: number }[] = [];
  await page.route("**/eve/v1/flamingo/session-end", async (route) => {
    ended.push(route.request().postDataJSON());
    await route.fulfill({ json: { saved: true } });
  });
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await expect(page.locator(".attempt")).toBeVisible({ timeout: 15_000 });
  await page.locator(".dock").getByText("New").click();
  await expect.poll(() => ended.length).toBe(1);
  expect(ended[0]).toMatchObject({ topic: "pronunciation" });
  expect(ended[0]!.turns).toBeGreaterThanOrEqual(1);
});

test("the bottom menu never scrolls away, even when the page is taller than the screen", async ({ page }) => {
  await mockApi(page);
  await quiet(page);
  await page.addInitScript(() => localStorage.setItem("flamingo.handsFree", "false"));
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await page.locator(".dock").getByText("Settings").click(); // a long panel: the page grows
  await expect(page.locator(".sheet.settings")).toBeVisible();
  const height = page.viewportSize()!.height;
  for (const y of [0, 100_000]) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(100);
    const box = (await page.locator(".dock").boundingBox())!;
    expect(box.y, "dock top on screen").toBeGreaterThan(0);
    expect(box.y + box.height, "dock bottom on screen").toBeLessThanOrEqual(height + 1);
  }
  // Nothing in the panel hides behind it: its last control scrolls clear of the dock.
  const last = page.locator(".sheet.settings button").last();
  await last.scrollIntoViewIfNeeded();
  const dockTop = (await page.locator(".dock").boundingBox())!.y;
  const lastBox = (await last.boundingBox())!;
  expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(dockTop + 40);
});

test("the bottom menu stays on screen, even with a panel open", async ({ page }) => {
  await mockApi(page);
  await quiet(page);
  await fakeMic(page, "Good morning");
  await page.goto("/");
  await page.getByText("Pronounce", { exact: true }).click();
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
  await page.getByText("Pronounce", { exact: true }).click();
  await page.getByRole("button", { name: /Flamingo/ }).first().click();
  await expect(page.getByText(/This browser can't recognize speech/)).toBeVisible({ timeout: 15_000 });
});

test.describe("progress", () => {
  test("shows the measured English level and how it's calculated", async ({ page }) => {
    await mockApi(page, MEASURED);
    await page.goto("/");
    await page.getByRole("button", { name: "My progress" }).click();
    await expect(page.getByText("English B1")).toBeVisible();
    await expect(page.getByText("Intermediate", { exact: true })).toBeVisible();
    // The six steps, A1 to C2, with theirs lit.
    await expect(page.locator(".ladder li")).toHaveText(["A1", "A2", "B1", "B2", "C1", "C2"]);
    await expect(page.locator(".ladder li.here")).toHaveText("B1");
    await expect(page.getByText(/Practice: level 4/)).toBeVisible();
    const level = page.getByRole("button", { name: /How I measure it/ });
    await expect(level).toContainText("confidence medium");
    await level.click();
    await expect(page.getByText("Sentence length")).toBeVisible();
    await expect(page.getByText("11.2 words per turn")).toBeVisible();
  });

  test("shows what Flamingo knows about you and what comes back today", async ({ page }) => {
    await mockApi(page, MEASURED);
    await page.goto("/");
    await page.getByRole("button", { name: "My progress" }).click();
    await expect(page.locator(".about-chip.world")).toContainText("professional kitchen");
    await expect(page.locator(".about-chip")).toHaveCount(3);
    await expect(page.locator(".review-list li")).toContainText("call it a day");
    await expect(page.getByText("3 already learned")).toBeVisible();
  });

  test("invites a new learner to say what they do", async ({ page }) => {
    await mockApi(page, NEW_LEARNER);
    await page.goto("/");
    await page.getByRole("button", { name: "My progress" }).click();
    await expect(page.getByText(/Tell Flamingo what you do/)).toBeVisible();
  });

  test("never says \"measuring\": a new learner sees how to get their level, then a provisional one", async ({ page }) => {
    await mockApi(page, NEW_LEARNER);
    await page.goto("/");
    await page.getByRole("button", { name: "My progress" }).click();
    await expect(page.locator(".hero-level")).toHaveText("Your English");
    await expect(page.getByText(/Your level shows up with your first sentence/)).toBeVisible();
    await expect(page.getByText(/midiendo/i)).toHaveCount(0);
    await expect(page.locator(".ladder li")).toHaveCount(6);
    await expect(page.locator(".ladder li.here")).toHaveCount(0);
  });

  test("going back to it shows the last numbers at once, no reload", async ({ page }) => {
    await mockApi(page, MEASURED);
    await page.goto("/");
    await page.getByRole("button", { name: "My progress" }).click();
    await expect(page.getByText("English B1")).toBeVisible();
    await page.getByRole("button", { name: "Talk" }).click();
    // The server is slow now: the dashboard must not wait for it.
    await page.route("**/eve/v1/flamingo/progress", async (route) => {
      await new Promise((r) => setTimeout(r, 4000));
      await route.fulfill({ json: MEASURED });
    });
    await page.getByRole("button", { name: "My progress" }).click();
    await expect(page.getByText("English B1")).toBeVisible({ timeout: 500 });
    // No loading placeholder instead of the dashboard.
    await expect(page.locator("p.muted", { hasText: /^…$/ })).toHaveCount(0);
  });

  test("refreshes by itself when new progress arrives", async ({ page }) => {
    let progress: object = NEW_LEARNER;
    await mockApi(page, progress);
    await page.route("**/eve/v1/flamingo/progress", (route) => route.fulfill({ json: progress }));
    await page.clock.install();
    await page.goto("/");
    await page.getByRole("button", { name: "My progress" }).click();
    await expect(page.getByText(/Your level shows up with your first sentence/)).toBeVisible();
    progress = MEASURED;
    await page.clock.runFor(9_000);
    await expect(page.getByText("English B1")).toBeVisible();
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
