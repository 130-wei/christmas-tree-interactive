import { APP_CONFIG } from "../config";
import type {
  GestureInput,
  HandGesture,
  HandReading,
  Landmark,
} from "../types";

const distance = (a: Landmark, b: Landmark) =>
  Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));

function fingerExtended(
  points: Landmark[],
  tip: number,
  pip: number,
  wrist: Landmark,
) {
  const tipToWrist = distance(points[tip], wrist);
  const pipToWrist = distance(points[pip], wrist);
  const knuckleToTip = distance(points[tip], points[pip - 1]);
  return tipToWrist > pipToWrist * 1.12 && knuckleToTip > pipToWrist * 0.55;
}

function fingertipFeatures(points: Landmark[], handSize: number) {
  const tips = [4, 8, 12, 16, 20].map((index) => points[index]);
  const spread = pointSpread(tips, handSize);
  const fingerSpread = pointSpread(tips.slice(1), handSize);
  const tipDistance =
    tips.reduce((sum, point) => sum + distance(point, points[0]), 0) /
    tips.length /
    handSize;
  return { spread, fingerSpread, tipDistance };
}

function pointSpread(tips: Landmark[], handSize: number) {
  const center = { x: 0, y: 0, z: 0 };
  for (const point of tips) {
    center.x += point.x / tips.length;
    center.y += point.y / tips.length;
    center.z += (point.z ?? 0) / tips.length;
  }
  return (
    tips.reduce((sum, point) => sum + distance(point, center), 0) /
    tips.length /
    handSize
  );
}

export function classifyHand(landmarks: Landmark[]): HandReading {
  if (
    landmarks.length !== 21 ||
    landmarks.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
  ) {
    return { gesture: "unknown", confidence: 0, landmarks };
  }

  const wrist = landmarks[0];
  const handSize = Math.max(distance(wrist, landmarks[9]), 0.001);
  const index = fingerExtended(landmarks, 8, 6, wrist);
  const middle = fingerExtended(landmarks, 12, 10, wrist);
  const ring = fingerExtended(landmarks, 16, 14, wrist);
  const pinky = fingerExtended(landmarks, 20, 18, wrist);
  const extended = [index, middle, ring, pinky];
  const extendedCount = extended.filter(Boolean).length;
  const pinchGap = distance(landmarks[4], landmarks[8]) / handSize;
  const middleGap = distance(landmarks[4], landmarks[12]) / handSize;
  const pinch =
    pinchGap < APP_CONFIG.gestures.pinchRatio && middleGap > pinchGap * 1.25;
  const curledTips = [8, 12, 16, 20].map(
    (tip) => distance(landmarks[tip], wrist) / handSize,
  );
  const compact = curledTips.filter((value) => value < 1.75).length;
  const { spread, fingerSpread, tipDistance } = fingertipFeatures(
    landmarks,
    handSize,
  );
  const thumbRaised =
    distance(landmarks[4], wrist) / handSize > 1.9 &&
    distance(landmarks[4], landmarks[9]) / handSize > 1.1;
  const gun =
    index && !middle && !ring && !pinky && thumbRaised && pinchGap > 0.72;

  let gesture: HandGesture = "unknown";
  let confidence = 0.55;

  if (
    spread < APP_CONFIG.gestures.fivePinchMaxSpread &&
    fingerSpread < APP_CONFIG.gestures.fivePinchMaxFingerSpread &&
    tipDistance > APP_CONFIG.gestures.fivePinchMinTipDistance
  ) {
    gesture = "fivePinch";
    confidence = 0.9;
  } else if (pinch && middle && ring) {
    gesture = "pinch";
    confidence = Math.min(
      0.98,
      0.75 + (APP_CONFIG.gestures.pinchRatio - pinchGap) * 0.25,
    );
  } else if (extendedCount === 4 && pinchGap > 0.65) {
    gesture = "open";
    confidence = Math.min(0.98, 0.82 + pinchGap * 0.08);
  } else if (gun) {
    gesture = "gun";
    confidence = 0.93;
  } else if (extendedCount === 0 && compact === 4 && !thumbRaised) {
    gesture = "fist";
    confidence = 0.88;
  }

  return { gesture, confidence, landmarks };
}

export function combineHands(readings: HandReading[]): GestureInput {
  const gestures = readings.map((reading) => reading.gesture);
  if (gestures.length === 0) return "none";
  if (
    gestures.length >= 2 &&
    gestures.slice(0, 2).every((gesture) => gesture === "open")
  )
    return "doubleOpen";
  if (
    readings.some(
      (reading) =>
        reading.gesture === "pinch" && reading.handedness !== "Right",
    )
  )
    return "pinch";
  if (readings.length === 1 && readings[0].gesture === "gun") return "gun";
  if (
    readings.length === 1 &&
    readings.some(
      (reading) => reading.gesture === "open" && reading.handedness !== "Left",
    )
  )
    return "open";
  if (
    readings.length === 1 &&
    readings.some(
      (reading) =>
        reading.gesture === "fivePinch" && reading.handedness !== "Left",
    )
  )
    return "fivePinch";
  if (gestures.every((gesture) => gesture === "fist")) return "fist";
  return "unknown";
}

export function measureSingleHandOpenness(readings: HandReading[]) {
  if (
    readings.length !== 1 ||
    readings[0].handedness === "Left" ||
    !["open", "fivePinch"].includes(readings[0].gesture)
  )
    return null;
  const { landmarks } = readings[0];
  const handSize = Math.max(distance(landmarks[0], landmarks[9]), 0.001);
  const { spread } = fingertipFeatures(landmarks, handSize);
  return clamp01(
    (spread - APP_CONFIG.gestures.opennessMinSpread) /
      (APP_CONFIG.gestures.opennessMaxSpread -
        APP_CONFIG.gestures.opennessMinSpread),
  );
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function measureDoubleHandSpread(readings: HandReading[]) {
  if (
    readings.length < 2 ||
    !readings.slice(0, 2).every((reading) => reading.gesture === "open")
  )
    return null;
  const span = distance(readings[0].landmarks[0], readings[1].landmarks[0]);
  return Math.min(1, Math.max(0, (span - 0.22) / 0.4));
}

export const landmarkDistance = distance;
