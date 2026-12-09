import { Warning } from "@phosphor-icons/react";

import type { StageState } from "@/lib/stage-all";

/**
 * Where one file stands in a save. Nothing is drawn before a save is attempted and after a file has
 * landed: a fresh attachment used to show a 0% bar, which read as "stuck" when it had not been asked
 * to upload yet. The quiet word is the truth; the bar is only for a transfer that is happening.
 */
export function StageStrip({
  state,
  progress,
  onRetry,
}: {
  state?: StageState;
  progress?: number;
  onRetry?: () => void;
}) {
  if (!state || state === "staged") return null;
  if (state === "failed") {
    return (
      <span className="flex items-center gap-1 text-[10px] leading-tight text-[var(--destructive)]">
        <Warning size={11} aria-hidden="true" />
        <span className="truncate">Did not upload</span>
        {onRetry ? (
          <button type="button" onClick={onRetry} className="ml-auto shrink-0 cursor-pointer underline">
            Retry
          </button>
        ) : null}
      </span>
    );
  }
  if (state === "queued") {
    return (
      <span className="block font-mono text-[10px] uppercase tracking-[0.08em] leading-tight text-[var(--text-3)]">
        Not uploaded
      </span>
    );
  }
  const percent = Math.round((progress ?? 0) * 100);
  return (
    <span className="flex items-center gap-1.5">
      <span className="relative h-[2px] min-w-0 flex-1 bg-[var(--border)]" aria-hidden="true">
        <span
          className="absolute inset-y-0 left-0 bg-[var(--foreground)] transition-[width] duration-150"
          style={{ width: `${percent}%` }}
        />
      </span>
      <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--text-3)]" aria-live="polite">
        {percent}%
      </span>
    </span>
  );
}
