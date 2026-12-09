import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api";

import { stageFile } from "./upload";

type ProgressEvent = { lengthComputable: boolean; loaded: number; total: number };

class FakeXHR {
  static last: FakeXHR | null = null;
  method = "";
  url = "";
  body: unknown = null;
  responseType = "";
  status = 0;
  statusText = "";
  response: unknown = null;
  upload: { onprogress?: (event: ProgressEvent) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  ontimeout?: () => void;
  aborted = false;

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  send(body: unknown) {
    this.body = body;
    FakeXHR.last = this;
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
  }
  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total });
  }
  respond(status: number, response: unknown, statusText = "") {
    this.status = status;
    this.response = response;
    this.statusText = statusText;
    this.onload?.();
  }
}

const dto = { id: "a1b2c3d4e5f60718", name: "IMG_1.jpg", mime: "image/jpeg", size: 900, width: 2048, height: 1536 };

describe("stageFile", () => {
  beforeEach(() => {
    FakeXHR.last = null;
    vi.stubGlobal("XMLHttpRequest", FakeXHR);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts one file to the hopper and resolves with what the server measured", async () => {
    const promise = stageFile(new File(["x"], "IMG_1.jpg", { type: "image/jpeg" }), "IMG_1.jpg");
    const xhr = FakeXHR.last!;
    expect(xhr.method).toBe("POST");
    expect(xhr.url).toBe("/api/v1/uploads");
    expect(xhr.responseType).toBe("json");
    xhr.respond(201, dto);
    await expect(promise).resolves.toEqual(dto);
  });

  it("reports upload progress as a fraction", async () => {
    const seen: number[] = [];
    const promise = stageFile(new File(["x"], "a.jpg", { type: "image/jpeg" }), "a.jpg", {
      onProgress: (fraction) => seen.push(fraction),
    });
    FakeXHR.last!.progress(50, 100);
    FakeXHR.last!.progress(100, 100);
    FakeXHR.last!.respond(201, dto);
    await promise;
    expect(seen).toEqual([0.5, 1, 1]);
  });

  it("marks an efficient photo in the same request", async () => {
    const promise = stageFile(new File(["x"], "a.jpg", { type: "image/jpeg" }), "a.jpg", { origin: "efficient" });
    const body = FakeXHR.last!.body as FormData;
    expect(body.get("origin")).toBe("efficient");
    FakeXHR.last!.respond(201, { ...dto, origin: "efficient" });
    await expect(promise).resolves.toMatchObject({ origin: "efficient" });
  });

  it("turns a refused upload into the app's own error", async () => {
    const promise = stageFile(new File(["x"], "a.jpg", { type: "image/jpeg" }), "a.jpg");
    FakeXHR.last!.respond(413, { error: { code: "E_TOO_LARGE", message: "That is larger than this paste can hold." } });
    await expect(promise).rejects.toMatchObject({ status: 413, code: "E_TOO_LARGE" });
  });

  it("rejects a dropped connection as retryable, without inventing a status", async () => {
    const promise = stageFile(new File(["x"], "a.jpg", { type: "image/jpeg" }), "a.jpg");
    FakeXHR.last!.onerror?.();
    await expect(promise).rejects.toThrow("network");
    await expect(promise).rejects.not.toBeInstanceOf(ApiError);
  });

  it("aborts when the signal says so", async () => {
    const controller = new AbortController();
    const promise = stageFile(new File(["x"], "a.jpg", { type: "image/jpeg" }), "a.jpg", { signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(FakeXHR.last!.aborted).toBe(true);
  });
});
