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

  let gesture: HandGesture = "unknown";
  let confidence = 0.55;

  if (pinch && middle && ring) {
    gesture = "pinch";
    confidence = Math.min(
      0.98,
      0.75 + (APP_CONFIG.gestures.pinchRatio - pinchGap) * 0.25,
    );
  } else if (index && middle && !ring && !pinky) {
    gesture = "v";
    confidence = 0.92;
  } else if (
    index &&
    !middle &&
    !ring &&
    !pinky &&
    compact >= 2 &&
    pinchGap > APP_CONFIG.gestures.pinchRatio
  ) {
    gesture = "one";
    confidence = 0.9;
  } else if (extendedCount === 4 && pinchGap > 0.65) {
    gesture = "open";
    confidence = Math.min(0.98, 0.82 + pinchGap * 0.08);
  } else if (
    extendedCount <= 1 &&
    compact >= 3 &&
    pinchGap > APP_CONFIG.gestures.pinchRatio
  ) {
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
  if (
    readings.some(
      (reading) => reading.gesture === "v" && reading.handedness !== "Left",
    )
  )
    return "v";
  if (
    readings.some(
      (reading) => reading.gesture === "one" && reading.handedness !== "Left",
    )
  )
    return "one";
  if (
    readings.some(
      (reading) => reading.gesture === "open" && reading.handedness !== "Left",
    )
  )
    return "open";
  if (gestures.every((gesture) => gesture === "fist")) return "fist";
  return "unknown";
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
