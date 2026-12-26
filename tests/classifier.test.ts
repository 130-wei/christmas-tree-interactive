import { describe, expect, it } from "vitest";
import {
  classifyHand,
  combineHands,
  measureDoubleHandSpread,
} from "../src/gestures/classifier";
import type { Landmark } from "../src/types";

function hand(shape: "open" | "fist" | "v" | "pinch" | "one"): Landmark[] {
  const points = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.65 }));
  points[0] = { x: 0.5, y: 0.82 };
  points[9] = { x: 0.5, y: 0.56 };
  const extended: Record<number, number> = {
    5: 0.43,
    9: 0.51,
    13: 0.59,
    17: 0.66,
  };
  for (const [base, x] of Object.entries(extended).map(
    ([key, value]) => [Number(key), value] as const,
  )) {
    points[base] = { x, y: 0.6 };
    points[base + 1] = { x, y: 0.48 };
    points[base + 2] = { x, y: 0.4 };
    points[base + 3] = {
      x,
      y: base === 9 ? 0.16 : base === 5 ? 0.23 : base === 13 ? 0.25 : 0.34,
    };
  }
  points[4] = { x: 0.28, y: 0.58 };
  if (shape === "fist" || shape === "v" || shape === "one") {
    const folded =
      shape === "fist"
        ? [5, 9, 13, 17]
        : shape === "one"
          ? [9, 13, 17]
          : [13, 17];
    for (const base of folded) {
      points[base + 1] = { x: points[base].x, y: 0.59 };
      points[base + 2] = { x: points[base].x, y: 0.63 };
      points[base + 3] = { x: points[base].x, y: 0.7 };
    }
  }
  if (shape === "pinch") {
    points[8] = { x: 0.41, y: 0.35 };
    points[4] = { x: 0.415, y: 0.35 };
  }
  return points;
}

describe("hand classifier", () => {
  it("distinguishes all five supported gesture families", () => {
    expect(classifyHand(hand("open")).gesture).toBe("open");
    expect(classifyHand(hand("fist")).gesture).toBe("fist");
    expect(classifyHand(hand("v")).gesture).toBe("v");
    expect(classifyHand(hand("pinch")).gesture).toBe("pinch");
    expect(classifyHand(hand("one")).gesture).toBe("one");
  });

  it("rejects malformed landmarks", () => {
    expect(classifyHand([]).gesture).toBe("unknown");
    expect(
      classifyHand(hand("open").map((point) => ({ ...point, x: Number.NaN })))
        .gesture,
    ).toBe("unknown");
  });

  it("combines hands without confusing double open and pinch", () => {
    const open = classifyHand(hand("open"));
    const pinch = classifyHand(hand("pinch"));
    expect(combineHands([open, open])).toBe("doubleOpen");
    expect(combineHands([open, pinch])).toBe("pinch");
    expect(combineHands([])).toBe("none");
  });

  it("routes shape gestures to the right hand and photo pinch to the left", () => {
    const one = { ...classifyHand(hand("one")), handedness: "Right" as const };
    const leftOne = { ...one, handedness: "Left" as const };
    const rightV = {
      ...classifyHand(hand("v")),
      handedness: "Right" as const,
    };
    const leftPinch = {
      ...classifyHand(hand("pinch")),
      handedness: "Left" as const,
    };
    const rightPinch = {
      ...leftPinch,
      handedness: "Right" as const,
    };
    expect(combineHands([one])).toBe("one");
    expect(combineHands([leftOne])).toBe("unknown");
    expect(combineHands([rightV, leftPinch])).toBe("pinch");
    expect(combineHands([rightPinch])).toBe("unknown");
  });

  it("maps two open palms to a continuous spread value", () => {
    const left = classifyHand(hand("open"));
    const right = classifyHand(
      hand("open").map((point) => ({ ...point, x: point.x + 0.7 })),
    );
    expect(measureDoubleHandSpread([left, right])).toBeGreaterThan(0.9);
    expect(measureDoubleHandSpread([left])).toBeNull();
  });
});
