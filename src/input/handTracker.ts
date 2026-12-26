import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { APP_CONFIG } from "../config";
import {
  combineHands,
  measureDoubleHandSpread,
  measureSingleHandOpenness,
} from "../gestures/classifier";
import { classifyHand } from "../gestures/classifier";
import type { GestureInput, HandReading, Landmark } from "../types";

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

const START_TIMEOUT_MS = 120000;

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string,
  onLateValue?: (value: T) => void,
) {
  return new Promise<T>((resolve, reject) => {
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

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private lastVideoTime = -1;
  private active = false;
  private startVersion = 0;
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
  ) {}

  async start(onStage: (stage: HandTrackerStage) => void = () => {}) {
    const version = ++this.startVersion;
    const deadline = Date.now() + START_TIMEOUT_MS;
    const timeLeft = () => Math.max(1, deadline - Date.now());
    const assertCurrent = () => {
      if (version !== this.startVersion)
        throw new DOMException("Camera start cancelled", "AbortError");
    };
    let landmarker: HandLandmarker | null = null;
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
      const modelPromise = fetch(APP_CONFIG.gestures.modelAssetPath, {
        cache: "force-cache",
      }).then(async (response) => {
        if (!response.ok)
          throw new Error(`手势模型下载失败（HTTP ${response.status}）`);
        return new Uint8Array(await response.arrayBuffer());
      });
      const wasmPrefetch = fetch(
        `${APP_CONFIG.gestures.wasmBasePath}/vision_wasm_internal.wasm`,
        { cache: "force-cache" },
      ).then(async (response) => {
        if (!response.ok)
          throw new Error(`手势组件下载失败（HTTP ${response.status}）`);
        await response.arrayBuffer();
      });
      const [modelAssetBuffer] = await withTimeout(
        Promise.all([modelPromise, wasmPrefetch]),
        Math.min(90000, timeLeft()),
        "手势模型与组件下载超时",
      );
      const fileset = await FilesetResolver.forVisionTasks(
        APP_CONFIG.gestures.wasmBasePath,
      );
      assertCurrent();
      const options = {
        baseOptions: {
          modelAssetBuffer,
          delegate: "GPU" as const,
        },
        runningMode: "VIDEO" as const,
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };
      try {
        onStage("gpu");
        landmarker = await withTimeout(
          HandLandmarker.createFromOptions(fileset, options),
          Math.min(12000, timeLeft()),
          "GPU 手势模型初始化超时",
          (lateLandmarker) => lateLandmarker.close(),
        );
      } catch (gpuError) {
        assertCurrent();
        try {
          onStage("cpu");
          landmarker = await withTimeout(
            HandLandmarker.createFromOptions(fileset, {
              ...options,
              baseOptions: { ...options.baseOptions, delegate: "CPU" as const },
            }),
            Math.min(15000, timeLeft()),
            "兼容模式手势模型初始化超时",
            (lateLandmarker) => lateLandmarker.close(),
          );
        } catch (cpuError) {
          throw new AggregateError(
            [gpuError, cpuError],
            "Unable to initialize hand tracking with GPU or CPU",
          );
        }
      }
      assertCurrent();
      this.landmarker = landmarker;
      this.active = true;
      onStage("ready");
    } catch (error) {
      if (this.stream !== stream)
        stream?.getTracks().forEach((track) => track.stop());
      if (this.landmarker !== landmarker) landmarker?.close();
      this.stop();
      throw error;
    }
  }

  detect(now: number): HandDetection {
    if (!this.active || !this.landmarker || this.video.readyState < 2)
      return {
        input: "none",
        readings: [],
        pointer: null,
        spread: null,
        openness: null,
      };
    if (this.video.currentTime === this.lastVideoTime)
      return this.lastDetection;
    this.lastVideoTime = this.video.currentTime;
    const result = this.landmarker.detectForVideo(this.video, now);
    const readings = result.landmarks.map((landmarks, index) => {
      const detectedHand =
        result.handedness?.[index]?.[0]?.categoryName ?? "Right";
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
    return this.lastDetection;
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
    this.active = false;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.landmarker?.close();
    this.landmarker = null;
    this.lastVideoTime = -1;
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
