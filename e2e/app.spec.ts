import { test, expect } from "@playwright/test";

declare global {
  interface Window {
    __christmas: {
      getMode: () => string;
      setMode: (mode: "tree" | "scatter" | "galaxy" | "wreath") => void;
      openPhoto: (id: string) => void;
      getPhotoCount: () => number;
      getPhotoScreenPositions: () => { id: string; x: number; y: number }[];
      getInteractionState: () => {
        rotationX: number;
        rotationY: number;
        distance: number;
      };
      getBuildId: () => string;
      getCommit: () => string;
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

  await page.locator('[data-mode="galaxy"]').click();
  await page.waitForTimeout(1200);
  const target = await page.evaluate(
    () => window.__christmas.getPhotoScreenPositions()[0],
  );
  await page.mouse.click(target.x, target.y);
  await expect(page.locator("#photo-viewer")).toBeVisible();
  await expect(page.locator("#photo-title")).toHaveText("our-memory");
  await expect(page.locator("#photo-image")).toHaveAttribute("src", /^blob:/);
});

test("renders a nonblank tree and switches every scene", async ({
  page,
}, testInfo) => {
  await expect(page.locator("#scene canvas")).toBeVisible();
  await expect(page.locator("h1")).toContainText("把回忆");
  expect(await page.evaluate(() => window.__christmas.getPhotoCount())).toBe(8);
  await page.locator('[data-mode="galaxy"]').click();
  expect(await page.evaluate(() => window.__christmas.getMode())).toBe(
    "galaxy",
  );
  await page.locator('[data-mode="wreath"]').click();
  expect(await page.evaluate(() => window.__christmas.getMode())).toBe(
    "wreath",
  );
  await page.locator('[data-mode="tree"]').click();
  expect(await page.evaluate(() => window.__christmas.getMode())).toBe("tree");
  await page.waitForTimeout(700);
  await testInfo.attach("desktop-tree", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
});

test("opens a real projected photo and returns without losing state", async ({
  page,
}) => {
  await page.locator('[data-mode="galaxy"]').click();
  await page.waitForTimeout(1800);
  const target = await page.evaluate(
    () => window.__christmas.getPhotoScreenPositions()[0],
  );
  await page.mouse.click(target.x, target.y);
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
  await page.reload();
  await page.waitForFunction(() => Boolean(window.__christmas));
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
