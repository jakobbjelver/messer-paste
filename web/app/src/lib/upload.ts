import { errorFrom } from "@/api";

/**
 * One file, one request.
 *
 * The composer never sends a paste's bytes in the paste's own request: ten photos used to be one
 * multipart body, and one slow uplink turned the whole paste into a 125-second failure that the
 * server could only describe as "that request is not valid". Here each file lands on its own, with
 * its own progress, its own retry and its own failure.
 *
 * XHR, not fetch: `fetch` has no upload-progress event in Safari, and a two-minute wait with no
 * movement is what the old flow looked like from a phone.
 */
export type StagedUpload = {
  id: string;
  name: string;
  mime: string;
  size: number;
  width?: number;
  height?: number;
  origin?: string;
};

export type StageOptions = {
  onProgress?: (fraction: number) => void;
  /** "efficient" marks a photo the browser re-encoded before sending it. */
  origin?: "efficient" | "original";
  signal?: AbortSignal;
};

export function stageFile(blob: Blob, name: string, options: StageOptions = {}): Promise<StagedUpload> {
  const { onProgress, origin, signal } = options;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("aborted", "AbortError"));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/v1/uploads");
    xhr.responseType = "json";
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress?.(event.loaded / event.total);
    };
    const abort = () => xhr.abort();
    signal?.addEventListener("abort", abort, { once: true });
    const settle = () => signal?.removeEventListener("abort", abort);

    xhr.onload = () => {
      settle();
      const body = xhr.response as StagedUpload | null;
      if (xhr.status === 201 && body?.id) {
        onProgress?.(1);
        resolve(body);
        return;
      }
      reject(errorFrom(xhr.status, body, xhr.statusText));
    };
    xhr.onerror = () => {
      settle();
      // A dropped connection, not an answer: the caller retries this file and nothing else.
      reject(new Error("network"));
    };
    xhr.ontimeout = () => {
      settle();
      reject(new Error("timeout"));
    };
    xhr.onabort = () => {
      settle();
      reject(new DOMException("aborted", "AbortError"));
    };

    const form = new FormData();
    if (origin === "efficient") form.append("origin", "efficient");
    form.append("file", blob, name);
    xhr.send(form);
  });
}

/** The bytes that go on the wire for one draft file: the re-encoded copy when there is one. */
export function uploadBlob(file: { file?: File; upload?: Blob; name: string }): { blob: Blob; name: string } | null {
  const blob = file.upload ?? file.file;
  if (!blob) return null;
  return { blob, name: file.name };
}
