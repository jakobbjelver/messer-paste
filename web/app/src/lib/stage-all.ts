import { ApiError } from "@/api";
import type { StagedUpload } from "@/lib/upload";

/**
 * The pool that stages a draft's files.
 *
 * Two at a time, not ten: a phone's uplink is the bottleneck, and ten parallel bodies make every
 * progress bar crawl while the first failure is still unknown. A file that is already staged in an
 * earlier attempt is skipped, so "retry the one that failed" costs one file, not the whole paste.
 */
export type StageState = "queued" | "uploading" | "staged" | "failed";

export type StageItem = {
  key: string;
  blob: Blob;
  name: string;
  origin?: "efficient" | "original";
  /** Staged by an earlier attempt: never sent twice. */
  uploadId?: string;
};

export type StageHooks = {
  onState: (key: string, state: StageState) => void;
  onProgress: (key: string, fraction: number) => void;
  onStaged: (key: string, upload: StagedUpload) => void;
};

export type StageOptions = {
  concurrency?: number;
  retries?: number;
  retryDelayMs?: number;
  signal?: AbortSignal;
};

export type StageResult = { staged: string[]; failed: string[]; cancelled: boolean };

/** A cut connection is worth another try; a 413 is not, and neither is a cancelled upload. */
export function isRetryable(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") return false;
  if (error instanceof ApiError) {
    return error.status === 408 || error.status === 429 || error.status >= 500;
  }
  return true;
}

export async function stageAll(
  items: StageItem[],
  stage: (item: StageItem, onProgress: (fraction: number) => void, signal?: AbortSignal) => Promise<StagedUpload>,
  hooks: StageHooks,
  options: StageOptions = {},
): Promise<StageResult> {
  const { concurrency = 2, retries = 2, retryDelayMs = 500, signal } = options;
  const queue = items.filter((item) => !item.uploadId);
  const staged: string[] = items.filter((item) => item.uploadId).map((item) => item.key);
  const failed: string[] = [];
  let cancelled = false;
  let cursor = 0;

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  async function worker() {
    for (;;) {
      if (signal?.aborted) {
        cancelled = true;
        return;
      }
      const index = cursor++;
      if (index >= queue.length) return;
      const item = queue[index];
      hooks.onState(item.key, "uploading");
      let attempt = 0;
      for (;;) {
        try {
          const result = await stage(item, (fraction) => hooks.onProgress(item.key, fraction), signal);
          hooks.onStaged(item.key, result);
          hooks.onState(item.key, "staged");
          staged.push(item.key);
          break;
        } catch (error) {
          if (signal?.aborted) {
            cancelled = true;
            return;
          }
          if (attempt >= retries || !isRetryable(error)) {
            failed.push(item.key);
            hooks.onState(item.key, "failed");
            break;
          }
          attempt += 1;
          await sleep(retryDelayMs * attempt);
        }
      }
    }
  }

  const workers = Math.max(1, Math.min(concurrency, queue.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return { staged, failed, cancelled };
}
