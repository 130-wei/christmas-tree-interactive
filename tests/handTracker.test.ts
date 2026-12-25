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
  fetch: vi.fn(),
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
    vi.stubGlobal("fetch", mocks.fetch);
    mocks.forVisionTasks.mockResolvedValue({});
    mocks.fetch.mockResolvedValue({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(8),
    });
    mocks.getUserMedia.mockResolvedValue({
      getTracks: () => [{ stop: mocks.stopTrack }],
    });
    mocks.play.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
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
    expect(
      mocks.createFromOptions.mock.calls[0][1].baseOptions.modelAssetBuffer,
    ).toBeInstanceOf(Uint8Array);
    expect(mocks.stopTrack).not.toHaveBeenCalled();
    tracker.stop();
    expect(mocks.stopTrack).toHaveBeenCalledOnce();
    expect(mocks.closeLandmarker).toHaveBeenCalledOnce();
  });

  it("shows video before model loading and stops it if playback fails", async () => {
    const order: string[] = [];
    mocks.play.mockImplementation(() => {
      order.push("video");
      return Promise.reject(new Error("playback rejected"));
    });
    mocks.createFromOptions.mockImplementation(() => {
      order.push("model");
      return Promise.resolve({ close: mocks.closeLandmarker });
    });
    const tracker = createTracker();

    await expect(tracker.start()).rejects.toThrow("playback rejected");

    expect(mocks.stopTrack).toHaveBeenCalledOnce();
    expect(order).toEqual(["video"]);
    expect(mocks.createFromOptions).not.toHaveBeenCalled();
  });

  it("switches to CPU when GPU initialization exceeds its deadline", async () => {
    vi.useFakeTimers();
    mocks.createFromOptions
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce({ close: mocks.closeLandmarker });
    const tracker = createTracker();
    const stages: string[] = [];

    const starting = tracker.start((stage) => stages.push(stage));
    await vi.advanceTimersByTimeAsync(12000);
    await starting;

    expect(stages).toContain("gpu");
    expect(stages).toContain("cpu");
    expect(mocks.createFromOptions).toHaveBeenCalledTimes(2);
    tracker.stop();
  });

  it("rejects a permission request that never settles", async () => {
    vi.useFakeTimers();
    mocks.getUserMedia.mockImplementation(() => new Promise(() => {}));
    const tracker = createTracker();

    const starting = tracker.start();
    const assertion = expect(starting).rejects.toThrow("等待摄像头授权超时");
    await vi.advanceTimersByTimeAsync(20000);
    await assertion;
  });

  it("allows slow model downloads beyond the previous 35 second budget", async () => {
    vi.useFakeTimers();
    mocks.fetch.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve({
              ok: true,
              arrayBuffer: async () => new ArrayBuffer(8),
            });
          }, 40000);
        }),
    );
    mocks.createFromOptions.mockResolvedValue({
      close: mocks.closeLandmarker,
    });
    const tracker = createTracker();
    const stages: string[] = [];

    const starting = tracker.start((stage) => stages.push(stage));
    await vi.advanceTimersByTimeAsync(40000);
    await starting;

    expect(stages).toContain("ready");
    tracker.stop();
  });
});
