/* global self, importScripts, URL, Blob, performance, setTimeout, clearTimeout */

var exports = {};

let landmarker = null;
let libraryLoaded = false;

function serializeError(error) {
  if (error instanceof AggregateError)
    return `${error.message}: ${error.errors.map(serializeError).join(" | ")}`;
  return error instanceof Error ? error.message : String(error);
}

function withTimeout(promise, timeoutMs, message, onLateValue) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      reject(new Error(message));
      void promise.then(onLateValue).catch(() => undefined);
    }, timeoutMs);
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function createHandLandmarker(
  wasmBinaryBuffer,
  wasmLoaderBuffer,
  modelAssetBuffer,
  visionBundleSource,
) {
  if (!libraryLoaded) {
    const visionBundleUrl = URL.createObjectURL(
      new Blob([visionBundleSource], { type: "text/javascript" }),
    );
    importScripts(visionBundleUrl);
    URL.revokeObjectURL(visionBundleUrl);
    libraryLoaded = true;
  }
  const { HandLandmarker } = exports;
  const wasmBinaryUrl = URL.createObjectURL(
    new Blob([wasmBinaryBuffer], { type: "application/wasm" }),
  );
  const wasmLoaderUrl = URL.createObjectURL(
    new Blob([wasmLoaderBuffer], { type: "text/javascript" }),
  );
  const releaseUrls = () => {
    URL.revokeObjectURL(wasmBinaryUrl);
    URL.revokeObjectURL(wasmLoaderUrl);
  };
  const fileset = {
    wasmBinaryPath: wasmBinaryUrl,
    wasmLoaderPath: wasmLoaderUrl,
  };
  const options = {
    baseOptions: { modelAssetBuffer, delegate: "CPU" },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.55,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  };
  let creating = null;
  try {
    self.postMessage({ type: "stage", stage: "cpu" });
    creating = HandLandmarker.createFromOptions(fileset, options);
    void creating.then(releaseUrls, releaseUrls);
    return await withTimeout(
      creating,
      30000,
      "手势模型初始化超时，请重试",
      (lateLandmarker) => lateLandmarker.close(),
    );
  } catch (error) {
    if (!creating) releaseUrls();
    throw new Error(`手势模型未能启动：${serializeError(error)}`);
  }
}

self.addEventListener("message", (event) => {
  const message = event.data;
  if (message.type === "init") {
    void createHandLandmarker(
      message.wasmBinaryBuffer,
      message.wasmLoaderBuffer,
      message.modelAssetBuffer,
      message.visionBundleSource,
    )
      .then((instance) => {
        landmarker = instance;
        self.postMessage({ type: "ready" });
      })
      .catch((error) => {
        self.postMessage({ type: "initError", message: serializeError(error) });
      });
    return;
  }

  const { bitmap, id, timestamp } = message;
  try {
    if (!landmarker) throw new Error("手势模型尚未就绪");
    const startedAt = performance.now();
    const result = landmarker.detectForVideo(bitmap, timestamp);
    self.postMessage({
      type: "result",
      id,
      inferenceMs: performance.now() - startedAt,
      landmarks: result.landmarks,
      handedness: result.handedness.map(
        (categories) => categories[0]?.categoryName ?? "Right",
      ),
    });
  } catch (error) {
    self.postMessage({
      type: "runtimeError",
      id,
      message: serializeError(error),
    });
  } finally {
    bitmap.close();
  }
});
