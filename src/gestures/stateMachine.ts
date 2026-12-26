import { APP_CONFIG } from "../config";
import type { GestureDebug, GestureInput } from "../types";

export class GestureStateMachine {
  private candidate: GestureInput = "none";
  private stable: GestureInput = "none";
  private frames = 0;
  private candidateStartedAt = 0;
  private lastSeenAt = 0;
  private lastEmittedAt = new Map<GestureInput, number>();

  update(input: GestureInput, now: number): GestureInput | null {
    if (input === "none") {
      this.candidate = "none";
      this.frames = 0;
      this.candidateStartedAt = 0;
      if (now - this.lastSeenAt > APP_CONFIG.gestures.lostGraceMs)
        this.stable = "none";
      return null;
    }

    this.lastSeenAt = now;
    if (input === "unknown") {
      this.candidate = "unknown";
      this.frames = 0;
      this.candidateStartedAt = 0;
      return null;
    }

    if (this.candidate === input) this.frames += 1;
    else {
      this.candidate = input;
      this.frames = 1;
      this.candidateStartedAt = now;
    }

    const required = APP_CONFIG.gestures.requiredFrames[input];
    const requiredMs = APP_CONFIG.gestures.requiredMs[input];
    if (
      this.frames < required ||
      now - this.candidateStartedAt < requiredMs ||
      this.stable === input
    )
      return null;

    const lastEmitted = this.lastEmittedAt.get(input) ?? -Infinity;
    if (now - lastEmitted < APP_CONFIG.gestures.cooldownMs) return null;

    this.stable = input;
    this.lastEmittedAt.set(input, now);
    return input;
  }

  resetGesture(input: GestureInput) {
    if (this.stable === input) this.stable = "none";
    if (this.candidate === input) {
      this.candidate = "none";
      this.frames = 0;
      this.candidateStartedAt = 0;
    }
  }

  reset() {
    this.candidate = "none";
    this.stable = "none";
    this.frames = 0;
    this.candidateStartedAt = 0;
    this.lastSeenAt = 0;
    this.lastEmittedAt.clear();
  }

  getDebug(): GestureDebug {
    return {
      candidate: this.candidate,
      stable: this.stable,
      frames: this.frames,
      handsLost:
        this.stable !== "none" &&
        performance.now() - this.lastSeenAt > APP_CONFIG.gestures.lostGraceMs,
    };
  }
}
