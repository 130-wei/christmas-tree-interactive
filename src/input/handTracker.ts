import { APP_CONFIG } from "../config";
import {
  combineHands,
  measureDoubleHandSpread,
  measureSingleHandOpenness,
} from "../gestures/classifier";
import { classifyHand } from "../gestures/classifier";
import type { GestureInput, HandReading, Landmark } from "../types";
import { withTimeout } from "./withTimeout";

const CONNECTIONS = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
] as const;

export interface HandDetection {
  input: GestureInput;
  readings: HandReading[];
  pointer: { x: number; y: number } | null;
  spread: number | null;
  openness: number | null;
}

export type HandTrackerStage =
  "permission" | "video" | "runtime" | "gpu" | "cpu" | "ready";

const START_TIMEOUT_MS = 180000;
const VISION_WASM_RUNTIME = WebAssembly.validate(
  new Uint8Array([
    0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1,
    8, 0, 65, 0, 253, 15, 253, 98, 11,
  ]),
)
  ? "vision_wasm_internal"
  : "vision_wasm_nosimd_internal";
const assetUrl = (path: string) => {
  const url = new URL(path, globalThis.location?.href ?? "http://localhost/");
  url.searchParams.set("v", APP_CONFIG.commit);
  return url.href;
};

async function fetchAssetBuffer(url: string, signal: AbortSignal) {
  const response = await fetch(url, { cache: "force-cache", signal });
  if (!response.ok)
    throw new Error(`手势资源下载失败（HTTP ${response.status}）`);
  return response.arrayBuffer();
}

async function raceAssetSources<T>(
  sources: ((signal: AbortSignal) => Promise<T>)[],
) {
  const controllers = sources.map(() => new AbortController());
  return new Promise<T>((resolve, reject) => {
    let pending = sources.length;
    let settled = false;
    const errors: unknown[] = [];
    sources.forEach((source, index) => {
      source(controllers[index].signal).then(
        (value) => {
          if (settled) return;
          settled = true;
          controllers.forEach((controller, otherIndex) => {
            if (otherIndex !== index) controller.abort();
          });
          resolve(value);
        },
        (error) => {
          errors[index] = error;
          pending -= 1;
          if (!settled && pending === 0) {
            settled = true;
            reject(new AggregateError(errors, "手势模型与组件下载失败"));
          }
        },
      );
    });
  });
}

function fetchWasmFileset(basePath: string) {
  return async (signal: AbortSignal) => {
    const [binaryBuffer, loaderBuffer] = await Promise.all([
      fetchAssetBuffer(`${basePath}/${VISION_WASM_RUNTIME}.wasm`, signal),
      fetchAssetBuffer(`${basePath}/${VISION_WASM_RUNTIME}.js`, signal),
    ]);
    return { binaryBuffer, loaderBuffer };
  };
}

type WorkerMessage =
  | { type: "stage"; stage: "gpu" | "cpu" }
  | { type: "ready" }
  | { type: "initError"; message: string }
  | {
      type: "result";
      id: number;
      inferenceMs: number;
      landmarks: Landmark[][];
      handedness: string[];
    }
  | { type: "runtimeError"; id: number; message: string };

export class HandTracker {
  private worker: Worker | null = null;
  private stream: MediaStream | null = null;
  private lastVideoTime = -1;
  private active = false;
  private startVersion = 0;
  private requestId = 0;
  private capturePending = false;
  private inferencePending = false;
  private captureSurface: OffscreenCanvas | null = null;
  private captureContext: OffscreenCanvasRenderingContext2D | null = null;
  private lastTimestamp = 0;
  private inferenceMs = 0;
  private detectionCount = 0;
  private cancelInit: (() => void) | null = null;
  private lastDetection: HandDetection = {
    input: "none",
    readings: [],
    pointer: null,
    spread: null,
    openness: null,
  };

  constructor(
    private video: HTMLVideoElement,
    private canvas: HTMLCanvasElement,
    private onRuntimeError: (error: Error) => void = () => {},
  ) {}

  async start(onStage: (stage: HandTrackerStage) => void = () => {}) {
    const version = ++this.startVersion;
    const deadline = Date.now() + START_TIMEOUT_MS;
    const timeLeft = () => Math.max(1, deadline - Date.now());
    const assertCurrent = () => {
      if (version !== this.startVersion)
        throw new DOMException("Camera start cancelled", "AbortError");
    };
    let stream: MediaStream | null = null;
    try {
      onStage("permission");
      stream = await withTimeout(
        navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 960 },
            height: { ideal: 720 },
          },
          audio: false,
        }),
        Math.min(20000, timeLeft()),
        "等待摄像头授权超时",
        (lateStream) => lateStream.getTracks().forEach((track) => track.stop()),
      );
      assertCurrent();
      this.stream = stream;
      this.video.srcObject = stream;
      onStage("video");
      await withTimeout(
        this.video.play(),
        Math.min(5000, timeLeft()),
        "摄像头画面启动超时",
      );
      assertCurrent();
      this.canvas.width = this.video.videoWidth || 960;
      this.canvas.height = this.video.videoHeight || 720;

      onStage("runtime");
      const modelPromise = raceAssetSources(
        APP_CONFIG.gestures.modelAssetPaths.map(
          (url) => (signal: AbortSignal) => fetchAssetBuffer(url, signal),
        ),
      ).then((buffer) => new Uint8Array(buffer));
      const wasmPrefetch = raceAssetSources(
        APP_CONFIG.gestures.wasmBasePaths.map(fetchWasmFileset),
      );
      const [modelAssetBuffer, wasmFileset] = await withTimeout(
        Promise.all([modelPromise, wasmPrefetch]),
        Math.min(150000, timeLeft()),
        "手势模型与组件下载超时",
      );
      assertCurrent();
      const worker = new Worker(assetUrl(APP_CONFIG.gestures.workerPath), {
        type: "classic",
        name: "christmas-hand-tracking",
      });
      this.worker = worker;
      worker.addEventListener("message", this.handleWorkerMessage);
      worker.addEventListener("error", this.handleWorkerError);
      await this.initializeWorker(
        worker,
        modelAssetBuffer,
        wasmFileset,
        onStage,
        Math.min(45000, timeLeft()),
      );
      assertCurrent();
      this.active = true;
      onStage("ready");
    } catch (error) {
      if (this.stream !== stream)
        stream?.getTracks().forEach((track) => track.stop());
      this.stop();
      throw error;
    }
  }

  private initializeWorker(
    worker: Worker,
    modelAssetBuffer: Uint8Array,
    wasmFileset: { binaryBuffer: ArrayBuffer; loaderBuffer: ArrayBuffer },
    onStage: (stage: HandTrackerStage) => void,
    timeoutMs: number,
  ) {
    return new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
        this.cancelInit = null;
      };
      const onMessage = (event: MessageEvent<WorkerMessage>) => {
        const message = event.data;
        if (message.type === "stage") onStage(message.stage);
        if (message.type === "ready") {
          cleanup();
          resolve();
        } else if (message.type === "initError") {
          cleanup();
          reject(new Error(message.message));
        }
      };
      const onError = (event: ErrorEvent) => {
        cleanup();
        reject(new Error(event.message || "手势工作线程初始化失败"));
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error("手势工作线程初始化超时"));
      }, timeoutMs);
      this.cancelInit = () => {
        cleanup();
        reject(new DOMException("Camera start cancelled", "AbortError"));
      };
      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", onError);
      worker.postMessage(
        {
          type: "init",
          modelAssetBuffer,
          wasmBinaryBuffer: wasmFileset.binaryBuffer,
          wasmLoaderBuffer: wasmFileset.loaderBuffer,
          visionBundlePath: assetUrl(APP_CONFIG.gestures.visionBundlePath),
        },
        [
          modelAssetBuffer.buffer,
          wasmFileset.binaryBuffer,
          wasmFileset.loaderBuffer,
        ],
      );
    });
  }

  detect(now: number): HandDetection {
    if (
      !this.active ||
      !this.worker ||
      this.video.readyState < 2 ||
      this.video.currentTime === this.lastVideoTime ||
      this.capturePending ||
      this.inferencePending
    )
      return this.lastDetection;
    this.lastVideoTime = this.video.currentTime;
    this.capturePending = true;
    const id = ++this.requestId;
    const width = this.video.videoWidth || 640;
    const height = this.video.videoHeight || 480;
    const scale = Math.min(
      1,
      APP_CONFIG.gestures.inferenceMaxWidth / width,
      APP_CONFIG.gestures.inferenceMaxHeight / height,
    );
    const options = {
      resizeWidth: Math.max(1, Math.round(width * scale)),
      resizeHeight: Math.max(1, Math.round(height * scale)),
      resizeQuality: "low" as const,
    };
    void Promise.resolve()
      .then(() => {
        const capture = this.captureFrame(options);
        return withTimeout(
          Promise.resolve(capture),
          5000,
          "摄像头帧捕获超时",
          (bitmap) => bitmap.close(),
        );
      })
      .then((bitmap) => {
        this.capturePending = false;
        if (!this.active || !this.worker) {
          bitmap.close();
          return;
        }
        this.inferencePending = true;
        this.lastTimestamp = Math.max(now, this.lastTimestamp + 1);
        this.worker.postMessage(
          {
            type: "detect",
            id,
            timestamp: this.lastTimestamp,
            bitmap,
          },
          [bitmap],
        );
      })
      .catch((error: unknown) => {
        this.capturePending = false;
        this.inferencePending = false;
        this.failRuntime(error);
      });
    return this.lastDetection;
  }

  private captureFrame(options: {
    resizeWidth: number;
    resizeHeight: number;
    resizeQuality: "low";
  }): ImageBitmap | Promise<ImageBitmap> {
    if (typeof OffscreenCanvas !== "undefined") {
      if (
        !this.captureSurface ||
        this.captureSurface.width !== options.resizeWidth ||
        this.captureSurface.height !== options.resizeHeight
      ) {
        this.captureSurface = new OffscreenCanvas(
          options.resizeWidth,
          options.resizeHeight,
        );
        this.captureContext = this.captureSurface.getContext("2d", {
          alpha: false,
        });
      }
      if (this.captureContext) {
        this.captureContext.drawImage(
          this.video,
          0,
          0,
          options.resizeWidth,
          options.resizeHeight,
        );
        return this.captureSurface!.transferToImageBitmap();
      }
    }
    return createImageBitmap(this.video, options);
  }

  private handleWorkerMessage = (event: MessageEvent<WorkerMessage>) => {
    const message = event.data;
    if (message.type === "runtimeError") {
      this.inferencePending = false;
      this.failRuntime(new Error(message.message));
      return;
    }
    if (message.type !== "result" || !this.active) return;
    this.inferencePending = false;
    this.inferenceMs = message.inferenceMs;
    this.detectionCount += 1;
    const result = message;
    const readings = result.landmarks.map((landmarks, index) => {
      const detectedHand = result.handedness[index] ?? "Right";
      return {
        ...classifyHand(landmarks as Landmark[]),
        // MediaPipe expects mirrored selfie input; getUserMedia provides raw frames.
        handedness:
          detectedHand === "Left" ? ("Right" as const) : ("Left" as const),
      };
    });
    this.drawLandmarks(result.landmarks as Landmark[][]);
    const pointerHand =
      readings.length === 1 &&
      readings[0].handedness !== "Left" &&
      ["open", "fivePinch"].includes(readings[0].gesture)
        ? readings[0]
        : undefined;
    const pointerLandmark = pointerHand?.landmarks[9];
    this.lastDetection = {
      input: combineHands(readings),
      readings,
      pointer: pointerLandmark
        ? { x: (1 - pointerLandmark.x) * 2 - 1, y: 1 - pointerLandmark.y * 2 }
        : null,
      spread: measureDoubleHandSpread(readings),
      openness: measureSingleHandOpenness(readings),
    };
  };

  private handleWorkerError = (event: ErrorEvent) => {
    event.preventDefault();
    this.failRuntime(new Error(event.message || "手势工作线程运行失败"));
  };

  private failRuntime(error: unknown) {
    if (!this.active) return;
    this.active = false;
    this.onRuntimeError(
      error instanceof Error ? error : new Error(String(error)),
    );
  }

  getPerformanceStats() {
    return {
      backend: "worker" as const,
      inferenceMs: this.inferenceMs,
      detectionCount: this.detectionCount,
      capturePending: this.capturePending || this.inferencePending,
    };
  }

  private drawLandmarks(hands: Landmark[][]) {
    const context = this.canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const scaleX = this.canvas.width;
    const scaleY = this.canvas.height;
    context.lineWidth = Math.max(2, this.canvas.width / 320);
    context.strokeStyle = "rgba(238,210,139,.85)";
    context.fillStyle = "#f8e8b4";
    for (const hand of hands) {
      context.beginPath();
      for (const [from, to] of CONNECTIONS) {
        context.moveTo(hand[from].x * scaleX, hand[from].y * scaleY);
        context.lineTo(hand[to].x * scaleX, hand[to].y * scaleY);
      }
      context.stroke();
      for (const point of hand) {
        context.beginPath();
        context.arc(
          point.x * scaleX,
          point.y * scaleY,
          Math.max(2, this.canvas.width / 240),
          0,
          Math.PI * 2,
        );
        context.fill();
      }
    }
  }

  stop() {
    this.startVersion += 1;
    this.cancelInit?.();
    this.active = false;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
    if (this.worker) {
      this.worker.removeEventListener("message", this.handleWorkerMessage);
      this.worker.removeEventListener("error", this.handleWorkerError);
      this.worker.terminate();
    }
    this.worker = null;
    this.lastVideoTime = -1;
    this.capturePending = false;
    this.inferencePending = false;
    this.captureSurface = null;
    this.captureContext = null;
    this.lastTimestamp = 0;
    this.inferenceMs = 0;
    this.detectionCount = 0;
    this.lastDetection = {
      input: "none",
      readings: [],
      pointer: null,
      spread: null,
      openness: null,
    };
    const context = this.canvas.getContext("2d");
    context?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
