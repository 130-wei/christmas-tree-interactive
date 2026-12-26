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
  const listeners = new Map<string, (event: { data: unknown }) => void>();
  const posted: { type: string; [key: string]: unknown }[] = [];
  let objectUrlId = 0;
  const context = {
    exports: {},
    Blob,
    URL: {
      createObjectURL: vi.fn(() => `blob:hand-worker-${++objectUrlId}`),
      revokeObjectURL: vi.fn(),
    },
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
    posted,
    context,
    emit(data: unknown) {
      listeners.get("message")?.({ data });
    },
  };
}

describe("classic hand worker", () => {
  afterEach(() => vi.useRealTimers());

  it("loads the local library and starts the CPU worker directly", async () => {
    const worker = createWorkerHarness();
    worker.createFromOptions.mockResolvedValueOnce({ close: vi.fn() });

    worker.emit({
      type: "init",
      modelAssetBuffer: new Uint8Array(8),
      wasmBinaryBuffer: new ArrayBuffer(8),
      wasmLoaderBuffer: new ArrayBuffer(8),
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
    expect(worker.createFromOptions).toHaveBeenCalledTimes(1);
    expect(worker.createFromOptions.mock.calls[0][0]).toEqual({
      wasmBinaryPath: "blob:hand-worker-1",
      wasmLoaderPath: "blob:hand-worker-2",
    });
    expect(worker.createFromOptions.mock.calls[0][1].baseOptions.delegate).toBe(
      "CPU",
    );
    expect(
      worker.posted
        .filter((message) => message.type === "stage")
        .map((message) => message.stage),
    ).toEqual(["cpu"]);
  });

  it("reports a clear error when CPU initialization exceeds its deadline", async () => {
    vi.useFakeTimers();
    const worker = createWorkerHarness();
    worker.createFromOptions.mockImplementationOnce(
      () => new Promise(() => {}),
    );

    worker.emit({
      type: "init",
      modelAssetBuffer: new Uint8Array(8),
      wasmBinaryBuffer: new ArrayBuffer(8),
      wasmLoaderBuffer: new ArrayBuffer(8),
      visionBundlePath: "/mediapipe/vision_bundle.js",
    });
    await vi.advanceTimersByTimeAsync(30000);
    await vi.waitFor(() =>
      expect(
        worker.posted.some((message) => message.type === "initError"),
      ).toBe(true),
    );

    expect(worker.createFromOptions).toHaveBeenCalledTimes(1);
    expect(
      worker.posted
        .filter((message) => message.type === "stage")
        .map((message) => message.stage),
    ).toEqual(["cpu"]);
    expect(worker.posted.at(-1)).toMatchObject({
      message: expect.stringContaining("手势模型初始化超时"),
    });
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
      wasmBinaryBuffer: new ArrayBuffer(8),
      wasmLoaderBuffer: new ArrayBuffer(8),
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
      wasmBinaryBuffer: new ArrayBuffer(8),
      wasmLoaderBuffer: new ArrayBuffer(8),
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
