import type { SceneMode } from "./types";

export const APP_CONFIG = {
  buildId: __APP_BUILD_ID__,
  commit: __APP_COMMIT__,
  scene: {
    particleCount: 7600,
    mobileParticleCount: 4800,
    snowCount: 420,
    maxPixelRatio: 1.75,
    transitionSpeed: 3.1,
    autoRotateSpeed: 0.075,
    resumeAutoRotateMs: 1800,
    minDistance: 12,
    maxDistance: 27,
  },
  gestures: {
    modelAssetPath:
      "https://testingcf.jsdelivr.net/gh/130-wei/christmas-tree-interactive@8ee6f2af42555103c61ae169361cbe336a0a9a0f/public/models/hand_landmarker.task",
    wasmBasePath:
      "https://testingcf.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm",
    requiredFrames: { open: 3, doubleOpen: 4, pinch: 3, v: 4, fist: 10 },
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
    tree: { index: "01", label: "圣诞树" },
    scatter: { index: "02", label: "星光散开" },
    galaxy: { index: "03", label: "回忆星河" },
    wreath: { index: "04", label: "圣诞花环" },
  } satisfies Record<SceneMode, { index: string; label: string }>,
} as const;

export const MODE_GESTURE_LABELS = {
  none: "寻找你的手",
  unknown: "调整手势",
  open: "单手张掌",
  doubleOpen: "双手张掌",
  pinch: "捏合选择",
  v: "比 V",
  fist: "握拳",
} as const;
