import { test, expect } from "@playwright/test";

declare global {
  interface Window {
    __christmas: {
      getMode: () => string;
      setMode: (mode: "tree" | "scatter" | "galaxy") => void;
      setDispersion: (value: number) => void;
      setCloudScale: (value: number) => void;
      openPhoto: (id: string) => void;
      getPhotoCount: () => number;
      getPhotoScreenPositions: () => { id: string; x: number; y: number }[];
      getInteractionState: () => {
        rotationX: number;
        rotationY: number;
        distance: number;
        dispersion: number;
        cloudScale: number;
      };
      getBuildId: () => string;
      getCommit: () => string;
      triggerFireworks: () => void;
      getFireworkState: () => {
        activeShells: number;
        activeParticles: number;
        volleys: number;
        lastTriggeredAt: number;
      };
      getPerformanceState: () => {
        fps: number;
        backend: "off" | "worker";
        inferenceMs: number;
        detectionCount: number;
        capturePending: boolean;
      };
    };
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto("/?debug=1");
  await page.waitForFunction(() => Boolean(window.__christmas));
});

test("serves the exact build manifest shown by the running app", async ({
  page,
  request,
}) => {
  const response = await request.get("/version.json");
  expect(response.ok()).toBeTruthy();
  const manifest = await response.json();
  const running = await page.evaluate(() => ({
    buildId: window.__christmas.getBuildId(),
    commit: window.__christmas.getCommit(),
  }));
  expect(manifest.buildId).toBe(running.buildId);
  expect(manifest.commit).toBe(running.commit);
});

test("keeps existing photos when a newly selected image is damaged", async ({
  page,
}) => {
  const validPng = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZrX8AAAAASUVORK5CYII=",
    "base64",
  );
  await page.locator("#photo-input").setInputFiles({
    name: "our-memory.png",
    mimeType: "image/png",
    buffer: validPng,
  });
  await expect
    .poll(() => page.evaluate(() => window.__christmas.getPhotoCount()))
    .toBe(1);

  await page.locator("#photo-input").setInputFiles({
    name: "damaged.png",
    mimeType: "image/png",
    buffer: Buffer.from("not a real png"),
  });
  await expect(page.locator("#toast")).toContainText("有一张照片未能读取");
  expect(await page.evaluate(() => window.__christmas.getPhotoCount())).toBe(1);

  await page.evaluate(() => {
    const photo = window.__christmas.getPhotoScreenPositions()[0];
    if (!photo) throw new Error("Expected the preserved photo to exist");
    window.__christmas.openPhoto(photo.id);
  });
  await expect(page.locator("#photo-viewer")).toBeVisible();
  await expect(page.locator("#photo-title")).toHaveText("our-memory");
  await expect(page.locator("#photo-image")).toHaveAttribute("src", /^blob:/);
});

test("renders the particle tree and only the requested scene controls", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.waitForFunction(() => Boolean(window.__christmas));
  await expect(page.locator("#scene canvas")).toBeVisible();
  await expect(page.locator("h1")).toContainText("把回忆");
  expect(await page.evaluate(() => window.__christmas.getPhotoCount())).toBe(7);
  await expect(page.locator('[data-mode="wreath"]')).toHaveCount(0);
  await expect(page.locator('[data-mode="heart"]')).toHaveCount(0);
  await page.waitForTimeout(700);
  await testInfo.attach("desktop-tree", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await page.locator('[data-mode="galaxy"]').click();
  expect(await page.evaluate(() => window.__christmas.getMode())).toBe(
    "galaxy",
  );
  await page.locator('[data-mode="tree"]').click();
  expect(await page.evaluate(() => window.__christmas.getMode())).toBe("tree");
});

test("gun fireworks create a cinematic volley and clean up every shell", async ({
  page,
}, testInfo) => {
  await page.waitForFunction(() => performance.now() > 5000);
  await page.evaluate(() => window.__christmas.triggerFireworks());
  const initial = await page.evaluate(() =>
    window.__christmas.getFireworkState(),
  );
  expect(initial.activeShells).toBe(3);
  expect(initial.activeParticles).toBeGreaterThan(3000);
  expect(initial.lastTriggeredAt).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__christmas.getMode())).toBe("tree");
  await page.waitForTimeout(550);
  await testInfo.attach("gun-fireworks", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await expect
    .poll(
      () =>
        page.evaluate(() => window.__christmas.getFireworkState().activeShells),
      { timeout: 10000 },
    )
    .toBe(0);
  expect(await page.evaluate(() => window.__christmas.getPhotoCount())).toBe(7);
});

test("photo viewer follows thumbnail order and supports previous and next", async ({
  page,
}) => {
  await page.locator(".photo-thumbnail").first().click();
  await expect(page.locator("#photo-viewer")).toBeVisible();
  await expect(page.locator("#photo-index")).toHaveText("1 / 7");
  await page.locator("#photo-next").click();
  await expect(page.locator("#photo-index")).toHaveText("2 / 7");
  await page.locator("#photo-previous").click();
  await expect(page.locator("#photo-index")).toHaveText("1 / 7");
  await page.keyboard.press("Escape");
  await expect(page.locator("#photo-viewer")).toBeHidden();
});

test("theme, light and quality controls change settings without changing mode", async ({
  page,
}) => {
  await page.locator("#settings-button").click();
  await expect(page.locator("#settings-drawer")).toBeVisible();
  await page.locator("#theme-select").selectOption("ice");
  await expect(page.locator("#app")).toHaveAttribute("data-theme", "ice");
  await page.locator("#brightness-control").fill("120");
  await page.locator("#quality-select").selectOption("low");
  expect(await page.evaluate(() => window.__christmas.getMode())).toBe("tree");
  await page.locator("#rotation-button").click();
  await expect(page.locator("#rotation-button")).toContainText("继续自转");
});

test("five-finger openness continuously scales the cloud without changing mode", async ({
  page,
}) => {
  await page.locator('[data-mode="galaxy"]').click();
  await page.evaluate(() => window.__christmas.setCloudScale(0.55));
  await expect
    .poll(() =>
      page.evaluate(() => window.__christmas.getInteractionState().cloudScale),
    )
    .toBeLessThan(0.7);
  await page.evaluate(() => window.__christmas.setCloudScale(1.6));
  await expect
    .poll(() =>
      page.evaluate(() => window.__christmas.getInteractionState().cloudScale),
    )
    .toBeGreaterThan(1.4);
  expect(await page.evaluate(() => window.__christmas.getMode())).toBe(
    "galaxy",
  );
});

test("double-hand dispersion continuously blends tree and galaxy", async ({
  page,
}) => {
  await page.evaluate(() => window.__christmas.setDispersion(0.5));
  await expect
    .poll(() =>
      page.evaluate(() => window.__christmas.getInteractionState().dispersion),
    )
    .toBeGreaterThan(0.25);
  expect(await page.evaluate(() => window.__christmas.getMode())).toBe(
    "scatter",
  );
  await page.evaluate(() => window.__christmas.setDispersion(1));
  await expect
    .poll(() =>
      page.evaluate(() => window.__christmas.getInteractionState().dispersion),
    )
    .toBeGreaterThan(0.85);
  await page.evaluate(() => window.__christmas.setDispersion(0));
  await expect
    .poll(() =>
      page.evaluate(() => window.__christmas.getInteractionState().dispersion),
    )
    .toBeLessThan(0.15);
});

test("opens a real projected photo and returns without losing state", async ({
  page,
}) => {
  await page.locator('[data-mode="galaxy"]').click();
  await page.waitForTimeout(1800);
  await expect
    .poll(
      async () => {
        const target = await page.evaluate(
          () => window.__christmas.getPhotoScreenPositions()[0],
        );
        if (!target) return false;
        await page.mouse.click(target.x, target.y);
        return page.locator("#photo-viewer").isVisible();
      },
      { timeout: 15000 },
    )
    .toBe(true);
  await expect(page.locator("#photo-viewer")).toBeVisible();
  await expect(page.locator("#photo-image")).toBeVisible();
  await page.locator("#photo-close").click();
  await expect(page.locator("#photo-viewer")).toBeHidden();
  expect(await page.evaluate(() => window.__christmas.getMode())).toBe(
    "galaxy",
  );
});

test("drag and wheel change actual scene transforms", async ({ page }) => {
  const before = await page.evaluate(() =>
    window.__christmas.getInteractionState(),
  );
  await page.mouse.move(900, 420);
  await page.mouse.down();
  await page.mouse.move(1020, 470, { steps: 8 });
  await page.mouse.up();
  const rotated = await page.evaluate(() =>
    window.__christmas.getInteractionState(),
  );
  expect(rotated.rotationY).not.toBe(before.rotationY);
  await page.mouse.wheel(0, 300);
  const zoomed = await page.evaluate(() =>
    window.__christmas.getInteractionState(),
  );
  expect(zoomed.distance).toBeGreaterThan(rotated.distance);
});

test("gift letter and help always provide a clear exit", async ({ page }) => {
  await page.locator("#wish-button").click();
  await expect(page.locator("#letter-overlay")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#letter-overlay")).toBeHidden();
  await page.locator("#help-button").click();
  await expect(page.locator("#help-overlay")).toBeVisible();
  await page.locator("#help-close").click();
  await expect(page.locator("#help-overlay")).toBeHidden();
});

test("mobile layout keeps controls usable and local model assets available", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForFunction(() => Boolean(window.__christmas));
  await page.waitForTimeout(700);
  await testInfo.attach("mobile-tree", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  await page.evaluate(() => window.__christmas.triggerFireworks());
  await page.waitForTimeout(100);
  await testInfo.attach("mobile-fireworks", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  const mobileFireworks = await page.evaluate(() =>
    window.__christmas.getFireworkState(),
  );
  expect(mobileFireworks.activeShells).toBe(3);
  expect(mobileFireworks.activeParticles).toBeGreaterThan(1000);
  expect(mobileFireworks.activeParticles).toBeLessThan(1600);
  await page.locator("#explore-button").click();
  await page.locator('[data-mode="galaxy"]').click();
  expect(await page.evaluate(() => window.__christmas.getMode())).toBe(
    "galaxy",
  );
  await expect(page.locator("#wish-button")).toBeInViewport();
  const response = await page.request.get("/models/hand_landmarker.task");
  expect(response.ok()).toBeTruthy();
  expect((await response.body()).byteLength).toBeGreaterThan(1000000);
  await page.waitForTimeout(900);
  await testInfo.attach("mobile-galaxy", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
});
