import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api";

import { isRetryable, stageAll, type StageItem } from "./stage-all";

const item = (n: number, extra: Partial<StageItem> = {}): StageItem => ({
  key: `k${n}`,
  blob: new Blob([String(n)]),
  name: `f${n}.jpg`,
  ...extra,
});

const hooks = () => ({
  onState: vi.fn(),
  onProgress: vi.fn(),
  onStaged: vi.fn(),
});

describe("isRetryable", () => {
  it("retries the connection, never a refusal", () => {
    expect(isRetryable(new Error("network"))).toBe(true);
    expect(isRetryable(new ApiError(408, "E_UPLOAD_CUT"))).toBe(true);
    expect(isRetryable(new ApiError(524, "E_INTERNAL"))).toBe(true);
    expect(isRetryable(new ApiError(413, "E_TOO_LARGE"))).toBe(false);
    expect(isRetryable(new ApiError(410, "E_UPLOAD_GONE"))).toBe(false);
    expect(isRetryable(new DOMException("aborted", "AbortError"))).toBe(false);
  });
});

describe("stageAll", () => {
  it("uploads two at a time and stages every file", async () => {
    let inFlight = 0;
    let peak = 0;
    const stage = vi.fn(async (entry: StageItem) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return { id: `id-${entry.key}`, name: entry.name, mime: "image/jpeg", size: 1 };
    });
    const result = await stageAll([item(1), item(2), item(3), item(4)], stage, hooks());
    expect(result.staged).toHaveLength(4);
    expect(result.failed).toHaveLength(0);
    expect(stage).toHaveBeenCalledTimes(4);
    expect(peak).toBe(2);
  });

  it("skips what is already staged, so a retry costs one file", async () => {
    const stage = vi.fn(async (entry: StageItem) => ({
      id: `id-${entry.key}`,
      name: entry.name,
      mime: "image/jpeg",
      size: 1,
    }));
    const result = await stageAll([item(1, { uploadId: "done" }), item(2)], stage, hooks());
    expect(stage).toHaveBeenCalledTimes(1);
    expect(result.staged).toEqual(["k1", "k2"]);
  });

  it("retries a dropped connection and reports the file that never made it", async () => {
    const stage = vi.fn(async (entry: StageItem) => {
      if (entry.key === "k2") throw new Error("network");
      return { id: `id-${entry.key}`, name: entry.name, mime: "image/jpeg", size: 1 };
    });
    const events = hooks();
    const result = await stageAll([item(1), item(2)], stage, events, { retries: 2, retryDelayMs: 1 });
    expect(result.failed).toEqual(["k2"]);
    expect(result.staged).toEqual(["k1"]);
    expect(stage.mock.calls.filter(([entry]) => (entry as StageItem).key === "k2")).toHaveLength(3);
    expect(events.onState).toHaveBeenCalledWith("k2", "failed");
  });

  it("does not retry a 413", async () => {
    const stage = vi.fn(async () => {
      throw new ApiError(413, "E_TOO_LARGE");
    });
    const result = await stageAll([item(1)], stage, hooks(), { retries: 3, retryDelayMs: 1 });
    expect(stage).toHaveBeenCalledTimes(1);
    expect(result.failed).toEqual(["k1"]);
  });

  it("stops when the signal is aborted", async () => {
    const controller = new AbortController();
    const stage = vi.fn(async () => {
      controller.abort();
      throw new DOMException("aborted", "AbortError");
    });
    const result = await stageAll([item(1), item(2), item(3)], stage, hooks(), { signal: controller.signal });
    expect(result.cancelled).toBe(true);
    expect(result.failed).toEqual([]);
  });
});
