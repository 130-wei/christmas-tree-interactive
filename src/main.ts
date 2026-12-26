import "./style.css";
import {
  createIcons,
  Sparkles,
  ImagePlus,
  VolumeX,
  Volume2,
  CircleHelp,
  ScanFace,
  ArrowUpRight,
  ShieldCheck,
  Trees,
  Orbit,
  Gift,
  X,
  Hand,
  Copy,
  Vibrate,
  Grip,
  MousePointer2,
  Maximize2,
  Settings2,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Mail,
  Eye,
  EyeOff,
} from "lucide";
import { APP_CONFIG, MODE_GESTURE_LABELS } from "./config";
import { GestureStateMachine } from "./gestures/stateMachine";
import { PointerControls } from "./input/pointerControls";
import { ChristmasScene } from "./scene/ChristmasScene";
import { createPlaceholderPhotos } from "./scene/textures";
import { AudioManager } from "./audio/AudioManager";
import type { GestureInput, PhotoItem, SceneMode, ThemeName } from "./types";
import type {
  HandDetection,
  HandTracker,
  HandTrackerStage,
} from "./input/handTracker";

const iconSet = {
  Sparkles,
  ImagePlus,
  VolumeX,
  Volume2,
  CircleHelp,
  ScanFace,
  ArrowUpRight,
  ShieldCheck,
  Trees,
  Orbit,
  Gift,
  X,
  Hand,
  Copy,
  Vibrate,
  Grip,
  MousePointer2,
  Maximize2,
  Settings2,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Mail,
  Eye,
  EyeOff,
};
const refreshIcons = () =>
  createIcons({ icons: iconSet, attrs: { "stroke-width": 1.6 } });
refreshIcons();

function element<T extends HTMLElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

const app = element("app");
const sceneContainer = element("scene");
const cameraPanel = element("camera-panel");
const cameraStatus = element("camera-status");
const cameraRetry = element<HTMLButtonElement>("camera-retry");
const cameraConnectionLabel = element("camera-connection-label");
const gestureBadge = element("gesture-badge");
const photoViewer = element("photo-viewer");
const letterOverlay = element("letter-overlay");
const helpOverlay = element("help-overlay");
const debugPanel = element("debug-panel");
const photoInput = element<HTMLInputElement>("photo-input");
const audio = new AudioManager();
const gestureState = new GestureStateMachine();
const scene = new ChristmasScene(sceneContainer);
let photos = createPlaceholderPhotos();
let userPhotoUrls: string[] = [];
let mode: SceneMode = "tree";
let tracker: HandTracker | null = null;
let cameraActive = false;
let cameraStarting = false;
let cameraRequestId = 0;
let activePhotoId: string | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let lastDetectionAt = 0;
let lastHandledDetection: HandDetection | null = null;
let lastDebugAt = 0;
let lowFpsSince = 0;
let degraded = false;
let fps = 60;
let currentGesture: GestureInput = "none";
let nextPhotoIndex = 0;
let photoOpenedByGesture = false;
let photoReleaseFrames = 0;

element("build-id").textContent = `BUILD ${APP_CONFIG.buildId}`;
const debugEnabled = new URLSearchParams(location.search).get("debug") === "1";
debugPanel.hidden = !debugEnabled;

function showToast(message: string, duration = 2800) {
  const toast = element("toast");
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add("visible");
  toastTimer = setTimeout(() => toast.classList.remove("visible"), duration);
}

function startExperience() {
  app.classList.add("is-immersive");
  scene.setImmersive(true);
}

function setMode(nextMode: SceneMode, synchronizeScene = true) {
  mode = nextMode;
  if (synchronizeScene) scene.setMode(nextMode);
  const label = APP_CONFIG.modeLabels[nextMode];
  element("mode-index").textContent = label.index;
  element("mode-label").textContent = label.label;
  document
    .querySelectorAll<HTMLButtonElement>("[data-mode]")
    .forEach((button) => {
      const selected =
        button.dataset.mode === nextMode ||
        (button.dataset.mode === "tree" && nextMode === "scatter");
      button.classList.toggle("active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  const hints: Record<SceneMode, string> = {
    tree: "张掌星云 · 开枪烟花 · 握拳返回",
    scatter: "双掌靠近聚成树，拉开展开星光云",
    galaxy: "右手掌心平移 · 五指捏合缩小、张开放大",
  };
  element("gesture-hint").lastElementChild!.textContent = hints[nextMode];
}

function updatePhotoThumbnails() {
  const container = element("photo-thumbnails");
  container.replaceChildren();
  photos.forEach((photo, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "photo-thumbnail";
    button.classList.toggle("active", photo.id === activePhotoId);
    button.setAttribute("aria-label", `查看第 ${index + 1} 张：${photo.title}`);
    button.style.backgroundImage = `url("${photo.url}")`;
    button.addEventListener("click", () => openPhoto(photo.id));
    container.appendChild(button);
  });
  element("photo-count-label").textContent = `${photos.length} 颗回忆`;
}

function openPhoto(photoId: string, fromGesture = false) {
  const photo = photos.find((item) => item.id === photoId);
  if (!photo) return;
  activePhotoId = photoId;
  photoOpenedByGesture = fromGesture;
  photoReleaseFrames = 0;
  nextPhotoIndex = photos.findIndex((item) => item.id === photoId) + 1;
  element<HTMLImageElement>("photo-image").src = photo.url;
  element("photo-title").textContent = photo.title;
  element("photo-index").textContent =
    `${photos.findIndex((item) => item.id === photoId) + 1} / ${photos.length}`;
  photoViewer.hidden = false;
  updatePhotoThumbnails();
  if (!fromGesture) element("photo-close").focus();
}

function closePhoto() {
  photoViewer.hidden = true;
  activePhotoId = null;
  photoOpenedByGesture = false;
  photoReleaseFrames = 0;
  gestureState.resetGesture("pinch");
  updatePhotoThumbnails();
}

function openNextPhoto() {
  if (!photos.length) return;
  const index = nextPhotoIndex % photos.length;
  nextPhotoIndex = index + 1;
  openPhoto(photos[index].id, true);
}

function stepPhoto(direction: number) {
  const current = Math.max(
    0,
    photos.findIndex((photo) => photo.id === activePhotoId),
  );
  const next = (current + direction + photos.length) % photos.length;
  openPhoto(photos[next].id);
}

function handleGesture(gesture: GestureInput) {
  if (activePhotoId) {
    if (gesture === "fist") {
      closePhoto();
      setMode("tree");
    }
    return;
  }
  if (gesture === "open" || gesture === "fivePinch") setMode("galaxy");
  else if (gesture === "fist") {
    closePhoto();
    setMode("tree");
    scene.setCloudPointer(0, 0);
  } else if (gesture === "pinch") openNextPhoto();
  else if (gesture === "gun") {
    scene.triggerFireworks();
    showToast("烟火为你绽放", 1800);
  }
}

async function startCamera() {
  if (cameraActive || cameraStarting) return;
  const requestId = ++cameraRequestId;
  cameraStarting = true;
  startExperience();
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraStarting = false;
    showToast("当前浏览器无法使用摄像头，已为你保留触屏体验", 4200);
    return;
  }
  cameraPanel.hidden = false;
  element("camera-show").hidden = true;
  cameraRetry.hidden = true;
  cameraConnectionLabel.textContent = "正在连接手势";
  cameraStatus.textContent = "正在准备手势模型与摄像头…";
  gestureBadge.textContent = "正在加载";
  let nextTracker: HandTracker | null = null;
  try {
    const { HandTracker: Tracker } = await import("./input/handTracker");
    nextTracker = new Tracker(
      element<HTMLVideoElement>("camera-video"),
      element<HTMLCanvasElement>("landmark-canvas"),
      handleCameraRuntimeError,
    );
    tracker = nextTracker;
    const stageMessages: Record<HandTrackerStage, string> = {
      permission: "请在浏览器中允许摄像头权限",
      video: "摄像头已连接，正在显示画面…",
      runtime: "正在下载手势模型与组件，请稍候…",
      gpu: "正在初始化手势模型，首次需要一点时间…",
      cpu: "正在快速初始化手势模型，首次请稍候…",
      ready: "手势已就绪",
    };
    await nextTracker.start((stage) => {
      if (requestId !== cameraRequestId) return;
      cameraStatus.textContent = stageMessages[stage];
      cameraConnectionLabel.textContent =
        stage === "video" ? "摄像头已连接" : "正在连接手势";
    });
    if (requestId !== cameraRequestId) {
      nextTracker.stop();
      return;
    }
    tracker = nextTracker;
    cameraActive = true;
    cameraConnectionLabel.textContent = "手势已连接";
    cameraStatus.textContent = "将手掌放在画面中央，短暂离镜不会退出";
    showToast("张掌星云、开枪烟花；握拳 1 秒返回圣诞树");
  } catch (error) {
    nextTracker?.stop();
    if (requestId !== cameraRequestId) return;
    console.error("Camera initialization failed", error);
    tracker = null;
    cameraConnectionLabel.textContent = "手势未连接";
    gestureBadge.textContent = "可重试或触屏";
    cameraStatus.textContent = cameraErrorMessage(error);
    cameraRetry.hidden = false;
    showToast("手势暂未开启，可重试或关闭面板使用触屏", 5000);
  } finally {
    if (requestId === cameraRequestId) cameraStarting = false;
  }
}

function cameraErrorMessage(error: unknown) {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError")
    return "未获得摄像头权限。请检查地址栏权限后重试，或关闭面板使用触屏。";
  if (name === "NotFoundError")
    return "没有找到可用摄像头。你可以关闭面板，继续完整触屏体验。";
  if (name === "NotReadableError")
    return "摄像头可能被其他应用占用。请关闭占用后重试，或使用触屏。";
  if (error instanceof AggregateError)
    return "手势模型未能在限定时间内启动。请重试，或关闭面板使用触屏。";
  const message = error instanceof Error ? error.message : "";
  if (message.includes("超时"))
    return `${message}。请检查网络或权限后重试，也可以关闭面板使用触屏。`;
  return "手势模型暂时未能启动。请重试，或关闭面板使用触屏。";
}

function handleCameraRuntimeError(error: Error) {
  console.error("Camera tracking stopped", error);
  cameraActive = false;
  cameraStarting = false;
  currentGesture = "none";
  lastHandledDetection = null;
  gestureState.reset();
  tracker?.stop();
  tracker = null;
  cameraConnectionLabel.textContent = "手势已暂停";
  gestureBadge.textContent = "可重试或触屏";
  cameraStatus.textContent =
    "手势识别暂时中断。请点击重新连接，或关闭面板使用触屏。";
  cameraRetry.hidden = false;
}

function stopCamera() {
  cameraRequestId += 1;
  cameraStarting = false;
  cameraActive = false;
  tracker?.stop();
  tracker = null;
  cameraPanel.hidden = true;
  element("camera-show").hidden = true;
  cameraRetry.hidden = true;
  cameraConnectionLabel.textContent = "手势准备中";
  currentGesture = "none";
  lastHandledDetection = null;
  gestureState.reset();
  if (photoOpenedByGesture) closePhoto();
}

const pointerControls = new PointerControls(sceneContainer, {
  onRotate: (x, y) => scene.rotate(x, y),
  onZoom: (delta) => scene.zoom(delta),
  onTap: (x, y) => {
    const photoId = scene.pickPhoto(x, y);
    if (photoId) openPhoto(photoId);
  },
  onInteraction: () => scene.pauseAutoRotate(),
});

document
  .querySelectorAll<HTMLButtonElement>("[data-mode]")
  .forEach((button) => {
    button.addEventListener("click", () => {
      startExperience();
      setMode(button.dataset.mode as SceneMode);
    });
  });
element("camera-button").addEventListener("click", startCamera);
element("camera-retry").addEventListener("click", startCamera);
element("camera-close").addEventListener("click", stopCamera);
element("camera-hide").addEventListener("click", () => {
  cameraPanel.hidden = true;
  element("camera-show").hidden = false;
});
element("camera-show").addEventListener("click", () => {
  cameraPanel.hidden = false;
  element("camera-show").hidden = true;
});
element("explore-button").addEventListener("click", () => {
  startExperience();
  showToast("拖动旋转，滚轮或双指缩放，点击光球查看照片");
});
element("photo-close").addEventListener("click", closePhoto);
element("photo-previous").addEventListener("click", () => stepPhoto(-1));
element("photo-next").addEventListener("click", () => stepPhoto(1));
photoViewer.addEventListener("click", (event) => {
  if (event.target === photoViewer) closePhoto();
});

function showLetter() {
  startExperience();
  setMode("galaxy");
  letterOverlay.hidden = false;
  element("letter-return").focus();
}
function closeLetter() {
  letterOverlay.hidden = true;
}
element("wish-button").addEventListener("click", showLetter);
element("letter-close").addEventListener("click", closeLetter);
element("letter-return").addEventListener("click", closeLetter);
element("help-button").addEventListener("click", () => {
  helpOverlay.hidden = false;
  element("help-close").focus();
});
element("help-close").addEventListener("click", () => {
  helpOverlay.hidden = true;
});
helpOverlay.addEventListener("click", (event) => {
  if (event.target === helpOverlay) helpOverlay.hidden = true;
});

element("fullscreen-button").addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    showToast("当前浏览器不支持全屏，仍可正常欣赏");
  }
});
const settingsDrawer = element("settings-drawer");
element("settings-button").addEventListener("click", () => {
  settingsDrawer.hidden = !settingsDrawer.hidden;
  element("settings-button").setAttribute(
    "aria-expanded",
    String(!settingsDrawer.hidden),
  );
});
element<HTMLSelectElement>("theme-select").addEventListener(
  "change",
  (event) => {
    const theme = (event.target as HTMLSelectElement).value as ThemeName;
    scene.setTheme(theme);
    app.dataset.theme = theme;
  },
);
element<HTMLSelectElement>("quality-select").addEventListener(
  "change",
  (event) => {
    scene.setPerformanceScale(
      (event.target as HTMLSelectElement).value === "low" ? 0.72 : 1,
    );
  },
);
element("camera-size-control").addEventListener("input", (event) => {
  cameraPanel.style.width = `${(event.target as HTMLInputElement).value}px`;
});
element("rotation-button").addEventListener("click", () => {
  const paused = app.classList.toggle("rotation-paused");
  scene.setAutoRotate(!paused);
  element("rotation-button").innerHTML =
    `<i data-lucide="${paused ? "play" : "pause"}"></i>${paused ? "继续自转" : "暂停自转"}`;
  refreshIcons();
});
for (const [id, setter] of [
  ["brightness-control", (value: number) => scene.setBrightness(value)],
  ["glow-control", (value: number) => scene.setGlow(value)],
  ["twinkle-control", (value: number) => scene.setTwinkle(value)],
] as const) {
  element<HTMLInputElement>(id).addEventListener("input", (event) => {
    setter(Number((event.target as HTMLInputElement).value) / 100);
  });
}

element("audio-button").addEventListener("click", async () => {
  try {
    const enabled = await audio.toggle();
    const button = element("audio-button");
    button.innerHTML = `<i data-lucide="${enabled ? "volume-2" : "volume-x"}"></i>`;
    button.setAttribute("aria-label", enabled ? "关闭音乐" : "开启音乐");
    button.title = enabled ? "关闭音乐" : "开启音乐";
    refreshIcons();
    showToast(enabled ? "冬日音乐已开启" : "音乐已关闭");
  } catch {
    showToast("当前浏览器暂时无法播放音乐");
  }
});

element("upload-button").addEventListener("click", () => photoInput.click());
photoInput.addEventListener("change", async () => {
  const files = [...(photoInput.files ?? [])];
  if (!files.length) return;
  const valid = files.filter(
    (file) =>
      (APP_CONFIG.photos.acceptedTypes as readonly string[]).includes(
        file.type,
      ) && file.size <= APP_CONFIG.photos.maxFileBytes,
  );
  if (valid.length !== files.length)
    showToast("部分照片已跳过：仅支持 10MB 内的 JPG、PNG 或 WebP");
  const available =
    APP_CONFIG.photos.maxFiles -
    (photos.some((photo) => !photo.isPlaceholder) ? photos.length : 0);
  const selected = valid.slice(0, Math.max(0, available));
  if (!selected.length) {
    showToast("最多可以放入 21 张照片");
    return;
  }
  const additions: PhotoItem[] = selected.map((file, index) => {
    const url = URL.createObjectURL(file);
    return {
      id: `personal-${Date.now()}-${index}`,
      url,
      title: file.name.replace(/\.[^.]+$/, "") || "我们的回忆",
    };
  });
  const previousPhotos = photos;
  const nextPhotos = photos.every((photo) => photo.isPlaceholder)
    ? additions
    : [...photos, ...additions];
  try {
    await scene.setPhotos(nextPhotos);
    photos = nextPhotos;
    nextPhotoIndex = 0;
    updatePhotoThumbnails();
    userPhotoUrls.push(...additions.map((photo) => photo.url));
    startExperience();
    showToast(`已把 ${additions.length} 张照片放进星光，仅保留在当前设备`);
  } catch {
    additions.forEach((photo) => URL.revokeObjectURL(photo.url));
    photos = previousPhotos;
    showToast("有一张照片未能读取，请换一张试试");
  } finally {
    photoInput.value = "";
  }
});

document.querySelector(".brand")!.addEventListener("click", (event) => {
  event.preventDefault();
  app.classList.remove("is-immersive");
  scene.setImmersive(false);
  closePhoto();
  closeLetter();
  helpOverlay.hidden = true;
  setMode("tree");
});
document.addEventListener("keydown", (event) => {
  if (!photoViewer.hidden && event.key === "ArrowLeft") stepPhoto(-1);
  if (!photoViewer.hidden && event.key === "ArrowRight") stepPhoto(1);
  if (event.key !== "Escape") return;
  if (!photoViewer.hidden) closePhoto();
  else if (!letterOverlay.hidden) closeLetter();
  else if (!helpOverlay.hidden) helpOverlay.hidden = true;
  else if (cameraActive) stopCamera();
});

const lifecycle = new AbortController();
window.addEventListener("resize", () => scene.resize(), {
  signal: lifecycle.signal,
});
document.addEventListener(
  "visibilitychange",
  () => {
    lastDetectionAt = 0;
  },
  { signal: lifecycle.signal },
);
window.addEventListener(
  "pagehide",
  () => {
    lifecycle.abort();
    pointerControls.dispose();
    tracker?.stop();
    scene.dispose();
    userPhotoUrls.forEach((url) => URL.revokeObjectURL(url));
    userPhotoUrls = [];
    void audio.dispose();
  },
  { once: true },
);

scene.setPhotos(photos).catch(() => showToast("示例照片暂时未能显示"));
updatePhotoThumbnails();
setMode("tree", false);

let previousTime = performance.now();
function frame(now: number) {
  const rawDelta = Math.max((now - previousTime) / 1000, 0.001);
  const delta = Math.min(rawDelta, 0.05);
  previousTime = now;
  if (!document.hidden) {
    if (
      cameraActive &&
      tracker &&
      now - lastDetectionAt >= APP_CONFIG.gestures.detectionIntervalMs
    ) {
      lastDetectionAt = now;
      const detection = tracker.detect(now);
      if (detection !== lastHandledDetection) {
        lastHandledDetection = detection;
        currentGesture = detection.input;
        gestureBadge.textContent = MODE_GESTURE_LABELS[currentGesture];
        const gesture = gestureState.update(currentGesture, now);
        if (
          detection.spread !== null &&
          gestureState.getDebug().stable === "doubleOpen" &&
          !activePhotoId
        ) {
          scene.setDispersion(detection.spread);
          scene.setCloudScale(1);
          const spreadMode: SceneMode =
            detection.spread < 0.14
              ? "tree"
              : detection.spread > 0.78
                ? "galaxy"
                : "scatter";
          if (spreadMode !== mode) setMode(spreadMode, false);
        }
        if (gesture) handleGesture(gesture);
        if (
          ["open", "fivePinch"].includes(gestureState.getDebug().stable) &&
          detection.pointer &&
          detection.openness !== null &&
          !activePhotoId
        ) {
          scene.setCloudPointer(detection.pointer.x, detection.pointer.y);
          scene.setCloudScale(0.55 + detection.openness * 1.05);
        }
        if (photoOpenedByGesture && activePhotoId) {
          const leftHandVisible = detection.readings.some(
            (reading) => reading.handedness === "Left",
          );
          photoReleaseFrames =
            leftHandVisible && currentGesture !== "pinch"
              ? photoReleaseFrames + 1
              : 0;
          if (photoReleaseFrames >= 2) closePhoto();
        }
      }
    }
    scene.update(delta, now / 1000);
    audio.update();
    fps = fps * 0.95 + (1 / rawDelta) * 0.05;
    if (fps < 38 && !degraded) {
      if (!lowFpsSince) lowFpsSince = now;
      if (now - lowFpsSince > 4000) {
        degraded = true;
        scene.setPerformanceScale(0.78);
      }
    } else if (fps >= 42) lowFpsSince = 0;

    if (debugEnabled && now - lastDebugAt > 250) {
      lastDebugAt = now;
      const debug = gestureState.getDebug();
      const tracking = tracker?.getPerformanceStats();
      debugPanel.textContent = [
        `BUILD ${APP_CONFIG.buildId}`,
        `MODE ${mode}  FPS ${fps.toFixed(1)}  QUALITY ${degraded ? "ADAPTIVE" : "HIGH"}`,
        `TRACK ${tracking ? `${tracking.backend.toUpperCase()} ${tracking.inferenceMs.toFixed(1)}ms #${tracking.detectionCount}` : "OFF"}`,
        `GESTURE ${currentGesture}  STABLE ${debug.stable}  FRAMES ${debug.frames}`,
        `CAMERA ${cameraActive ? "ON" : "OFF"}  PHOTO ${activePhotoId ?? "none"}`,
        `PARTICLES ${APP_CONFIG.scene.particleCount}  PHOTOS ${photos.length}`,
      ].join("\n");
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

Object.assign(window, {
  __christmas: {
    getMode: () => mode,
    setMode,
    openPhoto,
    closePhoto,
    getPhotoCount: () => photos.length,
    getPhotoScreenPositions: () => scene.getPhotoScreenPositions(),
    getInteractionState: () => scene.getInteractionState(),
    setDispersion: (value: number) => {
      scene.setDispersion(value);
      setMode(
        value < 0.14 ? "tree" : value > 0.78 ? "galaxy" : "scatter",
        false,
      );
    },
    setCloudScale: (value: number) => scene.setCloudScale(value),
    triggerFireworks: () => scene.triggerFireworks(),
    getFireworkState: () => scene.getFireworkState(),
    getBuildId: () => APP_CONFIG.buildId,
    getCommit: () => APP_CONFIG.commit,
    getFps: () => fps,
    getPerformanceState: () => ({
      fps,
      ...(tracker?.getPerformanceStats() ?? {
        backend: "off",
        inferenceMs: 0,
        detectionCount: 0,
        capturePending: false,
      }),
    }),
  },
});
