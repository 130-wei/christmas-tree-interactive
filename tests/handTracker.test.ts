import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HandTracker } from "../src/input/handTracker";

const mocks = vi.hoisted(() => ({
  getUserMedia: vi.fn(),
  stopTrack: vi.fn(),
  play: vi.fn(),
  fetch: vi.fn(),
  workerPost: vi.fn(),
  workerTerminate: vi.fn(),
  createImageBitmap: vi.fn(),
}));

class MockWorker {
  static instances: MockWorker[] = [];
  private listeners = new Map<string, Set<(event: unknown) => void>>();

  constructor() {
    MockWorker.instances.push(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void) {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: string, listener: (event: unknown) => void) {
    this.listeners.get(type)?.delete(listener);
  }

  postMessage(message: { type: string }) {
    mocks.workerPost(message);
    if (message.type === "init") {
      queueMicrotask(() => this.emit({ type: "ready" }));
    }
  }

  emit(data: unknown) {
    for (const listener of this.listeners.get("message") ?? [])
      listener({ data });
  }

  terminate() {
    mocks.workerTerminate();
  }
}

function createTracker(onRuntimeError: (error: Error) => void = () => {}) {
  const video = {
    srcObject: null,
    videoWidth: 960,
    videoHeight: 720,
    readyState: 2,
    currentTime: 0.01,
    play: mocks.play,
  } as unknown as HTMLVideoElement;
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => null,
  } as unknown as HTMLCanvasElement;
  return {
    tracker: new HandTracker(video, canvas, onRuntimeError),
    video,
  };
}

describe("hand tracker worker lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    MockWorker.instances = [];
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: mocks.getUserMedia },
    });
    vi.stubGlobal("fetch", mocks.fetch);
    vi.stubGlobal("Worker", MockWorker);
    vi.stubGlobal("createImageBitmap", mocks.createImageBitmap);
    mocks.fetch.mockResolvedValue({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(8),
    });
    mocks.getUserMedia.mockResolvedValue({
      getTracks: () => [{ stop: mocks.stopTrack }],
    });
    mocks.play.mockResolvedValue(undefined);
    mocks.createImageBitmap.mockResolvedValue({ close: vi.fn() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("shows video before model loading and stops it if playback fails", async () => {
    const order: string[] = [];
    mocks.play.mockImplementation(() => {
      order.push("video");
      return Promise.reject(new Error("playback rejected"));
    });
    const { tracker } = createTracker();

    await expect(tracker.start()).rejects.toThrow("playback rejected");

    expect(mocks.stopTrack).toHaveBeenCalledOnce();
    expect(order).toEqual(["video"]);
    expect(MockWorker.instances).toHaveLength(0);
  });

  it("rejects a permission request that never settles", async () => {
    vi.useFakeTimers();
    mocks.getUserMedia.mockImplementation(() => new Promise(() => {}));
    const { tracker } = createTracker();

    const starting = tracker.start();
    const assertion = expect(starting).rejects.toThrow("等待摄像头授权超时");
    await vi.advanceTimersByTimeAsync(20000);
    await assertion;
  });

  it("allows slow asset downloads without serial mirror fallbacks", async () => {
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
    const { tracker } = createTracker();
    const stages: string[] = [];

    const starting = tracker.start((stage) => stages.push(stage));
    await vi.advanceTimersByTimeAsync(80000);
    await starting;

    expect(stages).toContain("ready");
    expect(MockWorker.instances).toHaveLength(1);
    tracker.stop();
    expect(mocks.workerTerminate).toHaveBeenCalledOnce();
    expect(mocks.stopTrack).toHaveBeenCalledOnce();
  });

  it("falls back to local model assets when fast mirrors fail", async () => {
    mocks.fetch.mockImplementation(async (url) => {
      const local = String(url).startsWith("/");
      return {
        ok: local,
        arrayBuffer: async () => new ArrayBuffer(8),
      };
    });
    const { tracker } = createTracker();

    await tracker.start();

    const init = mocks.workerPost.mock.calls.find(
      ([message]) => message.type === "init",
    )?.[0];
    expect(init.wasmBinaryBuffer).toBeInstanceOf(ArrayBuffer);
    expect(init.wasmLoaderBuffer).toBeInstanceOf(ArrayBuffer);
    expect(
      mocks.fetch.mock.calls.some(([url]) =>
        String(url).startsWith("/models/hand_landmarker.task"),
      ),
    ).toBe(true);
    tracker.stop();
  });

  it("cancels slower downloads after the first complete source wins", async () => {
    const remoteSignals: AbortSignal[] = [];
    mocks.fetch.mockImplementation(async (url, options) => {
      if (!String(url).startsWith("/")) {
        remoteSignals.push(options.signal);
        return new Promise(() => {});
      }
      return {
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(8),
      };
    });
    const { tracker } = createTracker();

    await tracker.start();

    expect(remoteSignals.length).toBeGreaterThan(0);
    expect(remoteSignals.every((signal) => signal.aborted)).toBe(true);
    tracker.stop();
  });

  it("keeps inference off the synchronous path and only captures one frame at a time", async () => {
    let resolveBitmap: (value: { close: () => void }) => void = () => {};
    mocks.createImageBitmap.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveBitmap = resolve;
        }),
    );
    const { tracker, video } = createTracker();
    await tracker.start();
    const initial = tracker.detect(100);
    await Promise.resolve();

    expect(mocks.createImageBitmap).toHaveBeenCalledTimes(1);
    expect(mocks.createImageBitmap).toHaveBeenCalledWith(video, {
      resizeWidth: 640,
      resizeHeight: 480,
      resizeQuality: "low",
    });
    video.currentTime = 0.02;
    expect(tracker.detect(133)).toBe(initial);
    expect(mocks.createImageBitmap).toHaveBeenCalledTimes(1);

    resolveBitmap({ close: vi.fn() });
    await vi.waitFor(() => {
      expect(
        mocks.workerPost.mock.calls.some(
          ([message]) => message.type === "detect",
        ),
      ).toBe(true);
    });
    MockWorker.instances[0].emit({
      type: "result",
      id: 1,
      inferenceMs: 12,
      landmarks: [],
      handedness: [],
    });

    expect(tracker.detect(166)).not.toBe(initial);
    expect(tracker.getPerformanceStats()).toMatchObject({
      backend: "worker",
      inferenceMs: 12,
      detectionCount: 1,
      capturePending: true,
    });
    tracker.stop();
  });

  it("closes a late captured frame after the camera is stopped", async () => {
    let resolveBitmap: (value: { close: () => void }) => void = () => {};
    const close = vi.fn();
    mocks.createImageBitmap.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveBitmap = resolve;
        }),
    );
    const { tracker } = createTracker();
    await tracker.start();
    tracker.detect(100);
    await Promise.resolve();
    tracker.stop();

    resolveBitmap({ close });
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(
      mocks.workerPost.mock.calls.some(
        ([message]) => message.type === "detect",
      ),
    ).toBe(false);
  });

  it("captures resized video frames synchronously when OffscreenCanvas is available", async () => {
    const close = vi.fn();
    const drawImage = vi.fn();
    const transferToImageBitmap = vi.fn(() => ({ close }));
    class MockOffscreenCanvas {
      constructor(
        public width: number,
        public height: number,
      ) {}
      getContext() {
        return { drawImage };
      }
      transferToImageBitmap() {
        return transferToImageBitmap();
      }
    }
    vi.stubGlobal("OffscreenCanvas", MockOffscreenCanvas);
    const { tracker, video } = createTracker();
    await tracker.start();

    tracker.detect(100);
    await vi.waitFor(() => {
      expect(
        mocks.workerPost.mock.calls.some(
          ([message]) => message.type === "detect",
        ),
      ).toBe(true);
    });

    expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 640, 480);
    expect(transferToImageBitmap).toHaveBeenCalledOnce();
    expect(mocks.createImageBitmap).not.toHaveBeenCalled();
    tracker.stop();
  });

  it("reports worker inference failures without throwing into rendering", async () => {
    const onRuntimeError = vi.fn();
    const { tracker } = createTracker(onRuntimeError);
    await tracker.start();
    tracker.detect(100);
    await vi.waitFor(() => {
      expect(
        mocks.workerPost.mock.calls.some(
          ([message]) => message.type === "detect",
        ),
      ).toBe(true);
    });

    MockWorker.instances[0].emit({
      type: "runtimeError",
      id: 1,
      message: "inference failed",
    });

    expect(onRuntimeError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "inference failed" }),
    );
    expect(tracker.getPerformanceStats().capturePending).toBe(false);
  });
});
