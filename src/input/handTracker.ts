import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { combineHands } from "../gestures/classifier";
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
}

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private lastVideoTime = -1;
  private active = false;
  private lastDetection: HandDetection = {
    input: "none",
    readings: [],
    pointer: null,
  };

  constructor(
    private video: HTMLVideoElement,
    private canvas: HTMLCanvasElement,
  ) {}

  async start() {
    const base = import.meta.env.BASE_URL;
    let landmarker: HandLandmarker | null = null;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 960 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      const fileset = await FilesetResolver.forVisionTasks(
        `${base}mediapipe/wasm`,
      );
      const options = {
        baseOptions: {
          modelAssetPath: `${base}models/hand_landmarker.task`,
          delegate: "GPU" as const,
        },
        runningMode: "VIDEO" as const,
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };
      try {
        landmarker = await HandLandmarker.createFromOptions(fileset, options);
      } catch (gpuError) {
        try {
          landmarker = await HandLandmarker.createFromOptions(fileset, {
            ...options,
            baseOptions: { ...options.baseOptions, delegate: "CPU" as const },
          });
        } catch (cpuError) {
          throw new AggregateError(
            [gpuError, cpuError],
            "Unable to initialize hand tracking with GPU or CPU",
          );
        }
      }
      this.landmarker = landmarker;
      this.stream = stream;
      this.video.srcObject = stream;
      await this.video.play();
      this.canvas.width = this.video.videoWidth || 960;
      this.canvas.height = this.video.videoHeight || 720;
      this.active = true;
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
      return { input: "none", readings: [], pointer: null };
    if (this.video.currentTime === this.lastVideoTime)
      return this.lastDetection;
    this.lastVideoTime = this.video.currentTime;
    const result = this.landmarker.detectForVideo(this.video, now);
    const readings = result.landmarks.map((landmarks) =>
      classifyHand(landmarks as Landmark[]),
    );
    this.drawLandmarks(result.landmarks as Landmark[][]);
    const pinchHand = readings.find((reading) => reading.gesture === "pinch");
    const pointerLandmark = pinchHand?.landmarks[8];
    this.lastDetection = {
      input: combineHands(readings),
      readings,
      pointer: pointerLandmark
        ? { x: (1 - pointerLandmark.x) * 2 - 1, y: 1 - pointerLandmark.y * 2 }
        : null,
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
    this.active = false;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.landmarker?.close();
    this.landmarker = null;
    this.lastVideoTime = -1;
    this.lastDetection = { input: "none", readings: [], pointer: null };
    const context = this.canvas.getContext("2d");
    context?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
