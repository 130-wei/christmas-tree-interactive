import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HandLandmarker } from "@mediapipe/tasks-vision";
import { HandTracker } from "../src/input/handTracker";

const mocks = vi.hoisted(() => ({
  createFromOptions: vi.fn(),
  forVisionTasks: vi.fn(),
  getUserMedia: vi.fn(),
  stopTrack: vi.fn(),
  closeLandmarker: vi.fn(),
  play: vi.fn(),
}));

vi.mock("@mediapipe/tasks-vision", () => ({
  FilesetResolver: { forVisionTasks: mocks.forVisionTasks },
  HandLandmarker: { createFromOptions: mocks.createFromOptions },
}));

function createTracker() {
  const video = {
    srcObject: null,
    videoWidth: 960,
    videoHeight: 720,
    play: mocks.play,
  } as unknown as HTMLVideoElement;
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => null,
  } as unknown as HTMLCanvasElement;
  return new HandTracker(video, canvas);
}

describe("hand tracker lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: mocks.getUserMedia },
    });
    mocks.forVisionTasks.mockResolvedValue({});
    mocks.getUserMedia.mockResolvedValue({
      getTracks: () => [{ stop: mocks.stopTrack }],
    });
    mocks.play.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("falls back to CPU when GPU initialization fails", async () => {
    mocks.createFromOptions
      .mockRejectedValueOnce(new Error("GPU unavailable"))
      .mockResolvedValueOnce({ close: mocks.closeLandmarker });
    const tracker = createTracker();

    await tracker.start();

    expect(HandLandmarker.createFromOptions).toHaveBeenCalledTimes(2);
    expect(mocks.createFromOptions.mock.calls[0][1].baseOptions.delegate).toBe(
      "GPU",
    );
    expect(mocks.createFromOptions.mock.calls[1][1].baseOptions.delegate).toBe(
      "CPU",
    );
    expect(mocks.stopTrack).not.toHaveBeenCalled();
    tracker.stop();
    expect(mocks.stopTrack).toHaveBeenCalledOnce();
    expect(mocks.closeLandmarker).toHaveBeenCalledOnce();
  });

  it("releases camera and model resources when video playback fails", async () => {
    mocks.createFromOptions.mockResolvedValue({
      close: mocks.closeLandmarker,
    });
    mocks.play.mockRejectedValue(new Error("playback rejected"));
    const tracker = createTracker();

    await expect(tracker.start()).rejects.toThrow("playback rejected");

    expect(mocks.stopTrack).toHaveBeenCalledOnce();
    expect(mocks.closeLandmarker).toHaveBeenCalledOnce();
  });
});
