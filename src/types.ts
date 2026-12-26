export type SceneMode = "tree" | "scatter" | "galaxy";
export type HandGesture =
  "open" | "fivePinch" | "fist" | "pinch" | "gun" | "unknown";
export type GestureInput =
  | "none"
  | "open"
  | "fivePinch"
  | "doubleOpen"
  | "pinch"
  | "fist"
  | "gun"
  | "unknown";
export type Handedness = "Left" | "Right";
export type ThemeName = "classic" | "ice" | "rose" | "champagne";

export interface Landmark {
  x: number;
  y: number;
  z?: number;
}

export interface HandReading {
  gesture: HandGesture;
  confidence: number;
  landmarks: Landmark[];
  handedness?: Handedness;
}

export interface PhotoItem {
  id: string;
  url: string;
  title: string;
  isPlaceholder?: boolean;
}

export interface GestureDebug {
  candidate: GestureInput;
  stable: GestureInput;
  frames: number;
  handsLost: boolean;
}
