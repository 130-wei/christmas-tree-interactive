import { describe, expect, it } from "vitest";
import { GestureStateMachine } from "../src/gestures/stateMachine";

describe("gesture state machine", () => {
  it("requires consecutive frames and does not repeatedly fire a held gesture", () => {
    const machine = new GestureStateMachine();
    expect(machine.update("open", 100)).toBeNull();
    expect(machine.update("open", 133)).toBeNull();
    expect(machine.update("open", 166)).toBe("open");
    expect(machine.update("open", 199)).toBeNull();
  });

  it("rejects a single-frame gesture spike", () => {
    const machine = new GestureStateMachine();
    machine.update("open", 100);
    machine.update("open", 133);
    expect(machine.update("unknown", 166)).toBeNull();
    expect(machine.update("open", 199)).toBeNull();
    expect(machine.update("open", 232)).toBeNull();
    expect(machine.update("open", 265)).toBe("open");
  });

  it("keeps the current mode independent from brief hand loss", () => {
    const machine = new GestureStateMachine();
    machine.update("doubleOpen", 100);
    machine.update("doubleOpen", 133);
    expect(machine.update("doubleOpen", 166)).toBe("doubleOpen");
    expect(machine.update("doubleOpen", 199)).toBeNull();
    expect(machine.update("none", 900)).toBeNull();
    expect(machine.getDebug().stable).toBe("doubleOpen");
    machine.update("none", 1600);
    expect(machine.getDebug().stable).toBe("none");
  });

  it("requires a sustained fist", () => {
    const machine = new GestureStateMachine();
    for (let i = 1; i <= 9; i++)
      expect(machine.update("fist", i * 40)).toBeNull();
    expect(machine.update("fist", 400)).toBe("fist");
  });
});
