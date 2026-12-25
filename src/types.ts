export type SceneMode = "tree" | "scatter" | "galaxy" | "wreath";
export type HandGesture = "open" | "fist" | "pinch" | "v" | "unknown";
export type GestureInput =
  "none" | "open" | "doubleOpen" | "pinch" | "v" | "fist" | "unknown";

export interface Landmark {
  x: number;
  y: number;
  z?: number;
}

export interface HandReading {
  gesture: HandGesture;
  confidence: number;
  landmarks: Landmark[];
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
