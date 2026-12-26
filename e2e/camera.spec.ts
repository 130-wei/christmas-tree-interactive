import { test, expect } from "@playwright/test";

test.use({
  permissions: ["camera"],
  launchOptions: {
    args: [
      "--use-angle=swiftshader",
      "--enable-webgl",
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});

test("camera and hand model initialize without hanging", async ({
  page,
}, testInfo) => {
  // Linux CI uses software WebGL; retain every assertion with a realistic total budget.
  test.setTimeout(90_000);
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      // MediaPipe emits this CPU initialization INFO through console.error.
      !message
        .text()
        .includes("Created TensorFlow Lite XNNPACK delegate for CPU")
    )
      consoleErrors.push(message.text());
  });
  page.on("requestfailed", (request) => {
    const errorText = request.failure()?.errorText ?? "failed";
    // The winning asset source deliberately aborts its slower racing sources.
    if (
      errorText === "net::ERR_ABORTED" &&
      /hand_landmarker|vision_wasm_internal/.test(request.url())
    )
      return;
    failedRequests.push(`${request.url()} ${errorText}`);
  });

  await page.goto(process.env.CHRISTMAS_TEST_URL ?? "/?debug=1", {
    waitUntil: "domcontentloaded",
  });
  await page.locator("#camera-button").click();
  await expect(page.locator("#camera-status")).toHaveText(
    "将手掌放在画面中央，短暂离镜不会退出",
    { timeout: 30000 },
  );
  const video = await page.locator("#camera-video").evaluate((element) => {
    const video = element as HTMLVideoElement;
    const stream = video.srcObject as MediaStream | null;
    return {
      readyState: video.readyState,
      width: video.videoWidth,
      height: video.videoHeight,
      tracks: stream?.getTracks().map((track) => track.readyState) ?? [],
    };
  });
  expect(video.readyState).toBeGreaterThanOrEqual(2);
  expect(video.width).toBeGreaterThan(0);
  expect(video.tracks).toEqual(["live"]);
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__christmas.getPerformanceState().detectionCount,
      ),
    )
    .toBeGreaterThan(0);
  const tracking = await page.evaluate(() =>
    window.__christmas.getPerformanceState(),
  );
  expect(tracking.backend).toBe("worker");
  expect(tracking.inferenceMs).toBeGreaterThan(0);
  await page.evaluate(() => window.__christmas.triggerFireworks());
  expect(
    await page.evaluate(
      () => window.__christmas.getFireworkState().activeShells,
    ),
  ).toBe(3);
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__christmas.getPerformanceState().detectionCount,
      ),
    )
    .toBeGreaterThan(tracking.detectionCount);
  expect(consoleErrors).toEqual([]);
  expect(failedRequests).toEqual([]);

  await page.locator("#camera-hide").click();
  await expect(page.locator("#camera-panel")).toBeHidden();
  await expect(page.locator("#camera-show")).toBeVisible();
  await page.locator("#camera-show").click();
  await expect(page.locator("#camera-panel")).toBeVisible();
  await page.locator("#camera-close").click();
  await expect(page.locator("#camera-panel")).toBeHidden();
  await testInfo.attach("camera-diagnostics", {
    body: JSON.stringify({ video, consoleErrors, failedRequests }, null, 2),
    contentType: "application/json",
  });
});

test("permission failure stays visible, retryable and closable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          throw new DOMException(
            "Permission denied for test",
            "NotAllowedError",
          );
        },
      },
    });
  });
  await page.goto("/?debug=1");
  await page.locator("#camera-button").click();

  await expect(page.locator("#camera-panel")).toBeVisible();
  await expect(page.locator("#camera-connection-label")).toHaveText(
    "手势未连接",
  );
  await expect(page.locator("#camera-status")).toContainText(
    "未获得摄像头权限",
  );
  await expect(page.locator("#camera-retry")).toBeVisible();
  await page.locator("#camera-retry").click();
  await expect(page.locator("#camera-status")).toContainText(
    "未获得摄像头权限",
  );
  await page.locator("#camera-close").click();
  await expect(page.locator("#camera-panel")).toBeHidden();
  await page.locator('[data-mode="galaxy"]').click();
  expect(await page.evaluate(() => window.__christmas.getMode())).toBe(
    "galaxy",
  );
});
