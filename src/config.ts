import type { SceneMode } from "./types";

export const APP_CONFIG = {
  buildId: __APP_BUILD_ID__,
  commit: __APP_COMMIT__,
  scene: {
    particleCount: 11000,
    mobileParticleCount: 6500,
    snowCount: 260,
    maxPixelRatio: 1.6,
    transitionSpeed: 3.8,
    dispersionSmoothing: 5.5,
    autoRotateSpeed: 0.045,
    resumeAutoRotateMs: 1800,
    minDistance: 12,
    maxDistance: 27,
  },
  gestures: {
    modelAssetPath:
      "https://cdn.jsdelivr.net/gh/130-wei/christmas-tree-interactive@418bf19bab52edd992ec3f617f189c702e2a80e7/public/models/hand_landmarker.task",
    wasmBasePath:
      "https://gcore.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm",
    requiredFrames: { open: 2, doubleOpen: 3, pinch: 3, v: 3, fist: 10 },
    cooldownMs: 750,
    lostGraceMs: 1300,
    pinchRatio: 0.48,
    detectionIntervalMs: 33,
  },
  photos: {
    maxFiles: 12,
    maxFileBytes: 10 * 1024 * 1024,
    acceptedTypes: ["image/jpeg", "image/png", "image/webp"],
  },
  modeLabels: {
    tree: { index: "01", label: "一树星光" },
    scatter: { index: "02", label: "星光流动" },
    galaxy: { index: "03", label: "回忆星河" },
  } satisfies Record<SceneMode, { index: string; label: string }>,
} as const;

export const MODE_GESTURE_LABELS = {
  none: "寻找你的手",
  unknown: "调整手势",
  open: "单手张掌",
  doubleOpen: "双手张掌",
  pinch: "捏合选择",
  v: "两指 · 星河",
  fist: "握拳",
} as const;
