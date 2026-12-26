import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";

const workerSource = readFileSync(
  resolve(process.cwd(), "public/mediapipe/hand-worker.js"),
  "utf8",
);

function createWorkerHarness() {
  const createFromOptions = vi.fn();
  const forVisionTasks = vi.fn().mockResolvedValue({});
  const listeners = new Map<string, (event: { data: unknown }) => void>();
  const posted: { type: string; [key: string]: unknown }[] = [];
  const context = {
    exports: {},
    performance: { now: vi.fn(() => 0) },
    setTimeout,
    clearTimeout,
    Uint8Array,
    Error,
    AggregateError,
    Promise,
    postMessage: (message: { type: string }) => posted.push(message),
    importScripts: vi.fn(() => {
      context.exports = {
        FilesetResolver: { forVisionTasks },
        HandLandmarker: { createFromOptions },
      };
    }),
    addEventListener: (
      type: string,
      listener: (event: { data: unknown }) => void,
    ) => listeners.set(type, listener),
  };
  Object.assign(context, { self: context });
  const vmContext = vm.createContext(context);
  vm.runInContext(workerSource, vmContext);
  return {
    createFromOptions,
    forVisionTasks,
    posted,
    context,
    emit(data: unknown) {
      listeners.get("message")?.({ data });
    },
  };
}

describe("classic hand worker", () => {
  afterEach(() => vi.useRealTimers());

  it("loads the local library and falls back from GPU to CPU", async () => {
    const worker = createWorkerHarness();
    worker.createFromOptions
      .mockRejectedValueOnce(new Error("GPU unavailable"))
      .mockResolvedValueOnce({ close: vi.fn() });

    worker.emit({
      type: "init",
      modelAssetBuffer: new Uint8Array(8),
      wasmBasePath: "http://localhost/mediapipe/wasm",
      visionBundlePath: "http://localhost/mediapipe/vision_bundle.js",
    });
    await vi.waitFor(() =>
      expect(worker.posted.some((message) => message.type === "ready")).toBe(
        true,
      ),
    );

    expect(worker.context.importScripts).toHaveBeenCalledWith(
      "http://localhost/mediapipe/vision_bundle.js",
    );
    expect(worker.createFromOptions).toHaveBeenCalledTimes(2);
    expect(
      worker.createFromOptions.mock.calls.map(
        ([, options]) => options.baseOptions.delegate,
      ),
    ).toEqual(["GPU", "CPU"]);
    expect(
      worker.posted
        .filter((message) => message.type === "stage")
        .map((message) => message.stage),
    ).toEqual(["gpu", "cpu"]);
  });

  it("switches to CPU when GPU initialization exceeds its deadline", async () => {
    vi.useFakeTimers();
    const worker = createWorkerHarness();
    worker.createFromOptions
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce({ close: vi.fn() });

    worker.emit({
      type: "init",
      modelAssetBuffer: new Uint8Array(8),
      wasmBasePath: "/mediapipe/wasm",
      visionBundlePath: "/mediapipe/vision_bundle.js",
    });
    await vi.advanceTimersByTimeAsync(12000);
    await vi.waitFor(() =>
      expect(worker.posted.some((message) => message.type === "ready")).toBe(
        true,
      ),
    );

    expect(worker.createFromOptions).toHaveBeenCalledTimes(2);
    expect(
      worker.posted
        .filter((message) => message.type === "stage")
        .map((message) => message.stage),
    ).toEqual(["gpu", "cpu"]);
  });

  it("uses CPU directly on software WebGL renderers", async () => {
    const worker = createWorkerHarness();
    worker.createFromOptions.mockResolvedValue({ close: vi.fn() });
    Object.assign(worker.context, {
      OffscreenCanvas: class {
        getContext() {
          return {
            getExtension: (name: string) =>
              name === "WEBGL_debug_renderer_info"
                ? { UNMASKED_RENDERER_WEBGL: 1 }
                : { loseContext: vi.fn() },
            getParameter: () => "ANGLE (Google, SwiftShader Device)",
          };
        }
      },
    });

    worker.emit({
      type: "init",
      modelAssetBuffer: new Uint8Array(8),
      wasmBasePath: "/mediapipe/wasm",
      visionBundlePath: "/mediapipe/vision_bundle.js",
    });
    await vi.waitFor(() =>
      expect(worker.posted.some((message) => message.type === "ready")).toBe(
        true,
      ),
    );

    expect(worker.createFromOptions).toHaveBeenCalledTimes(1);
    expect(worker.createFromOptions.mock.calls[0][1].baseOptions.delegate).toBe(
      "CPU",
    );
    expect(
      worker.posted
        .filter((message) => message.type === "stage")
        .map((message) => message.stage),
    ).toEqual(["cpu"]);
  });

  it("returns inference results and closes every transferred bitmap", async () => {
    const worker = createWorkerHarness();
    const detectForVideo = vi.fn(() => ({
      landmarks: [[{ x: 0.5, y: 0.5 }]],
      handedness: [[{ categoryName: "Left" }]],
    }));
    worker.createFromOptions.mockResolvedValue({
      close: vi.fn(),
      detectForVideo,
    });
    worker.context.performance.now
      .mockReturnValueOnce(10)
      .mockReturnValueOnce(18);
    worker.emit({
      type: "init",
      modelAssetBuffer: new Uint8Array(8),
      wasmBasePath: "/mediapipe/wasm",
      visionBundlePath: "/mediapipe/vision_bundle.js",
    });
    await vi.waitFor(() =>
      expect(worker.posted.some((message) => message.type === "ready")).toBe(
        true,
      ),
    );
    const bitmap = { close: vi.fn() };

    worker.emit({ type: "detect", id: 7, timestamp: 100, bitmap });

    expect(detectForVideo).toHaveBeenCalledWith(bitmap, 100);
    expect(worker.posted.at(-1)).toMatchObject({
      type: "result",
      id: 7,
      inferenceMs: 8,
      handedness: ["Left"],
    });
    expect(bitmap.close).toHaveBeenCalledOnce();
  });
});
