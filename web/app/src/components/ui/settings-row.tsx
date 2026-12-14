"use client";

import { Lock, Warning } from "@phosphor-icons/react/dist/ssr";
import type { ReactNode } from "react";

export type SettingsRowProvenance =
  | { kind: "default" }
  | { kind: "custom"; onReset?: () => void; resetLabel?: string }
  | { kind: "env"; variable: string; hint?: ReactNode };

export type SettingsRowProps = {
  label: string;
  description?: ReactNode;
  /** The control's id, so the label points at it. Omit when `readOnly` renders text. */
  htmlFor?: string;
  /** Where the current value comes from. `custom` renders Reset in the marker slot. */
  provenance?: SettingsRowProvenance;
  /** The draft differs from the server's value. Rendered as a chip before the control. */
  unsaved?: boolean;
  error?: string;
  /** The value cannot be edited here (environment-pinned or boot-only): lock glyph, no marker. */
  locked?: boolean;
  /** Why it is locked, beside the control — a tip, not a second sentence under the description. */
  hint?: ReactNode;
  /** A value shown as text instead of a control — a read-only address, a MAC, a version. */
  readOnly?: ReactNode;
  /** Hide the marker slot (a row whose value has no default). */
  marker?: boolean;
  children?: ReactNode;
};

const MONO = "font-mono text-[10.5px] uppercase leading-none tracking-[0.1em]";
const MARKER = `${MONO} inline-flex h-6 shrink-0 items-center border border-[var(--border-strong)] bg-[var(--surface)] px-1.5 text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]`;

/**
 * One setting: what it is on the left, the control and where its value comes from on the right.
 *
 * The shape is Messer Paste's row — the estate's reference — including the parts that are easy to
 * lose when a block is written from a summary: the marker slot has a **fixed width**, so the control
 * beside it never moves when `Default` becomes `Reset`; the provenance sits *before* the control,
 * not under the label; a locked row says why twice (the variable's name and a hint); and an error
 * belongs to the row, not to the page.
 *
 * The two-column layout is a container query, not `sm:`: the same row works full width and inside a
 * 440 px panel without the app writing an override. The label never wraps the control (R16).
 */
export function SettingsRow({
  label,
  description,
  htmlFor,
  provenance = { kind: "default" },
  unsaved = false,
  error,
  locked = false,
  hint,
  readOnly,
  marker = true,
  children,
}: SettingsRowProps) {
  const env = provenance.kind === "env" ? provenance : null;
  const showMarker = marker && !locked && !readOnly;

  return (
    <div
      data-slot="settings-row"
      className="grid gap-2 border-b border-[var(--border)] px-4 py-3 last:border-b-0 @[26rem]:grid-cols-[minmax(0,1fr)_auto] @[26rem]:items-center @[26rem]:gap-6"
    >
      <div className="grid gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--foreground)]">
          {htmlFor ? (
            <label htmlFor={htmlFor} className="text-sm font-medium leading-tight">
              {label}
            </label>
          ) : (
            <span className="text-sm font-medium leading-tight">{label}</span>
          )}
          {locked ? <Lock size={14} aria-hidden="true" className="text-[var(--text-3)]" /> : null}
        </span>
        {description ? <span className="text-xs leading-snug text-[var(--text-2)]">{description}</span> : null}
        {error ? (
          <span role="alert" className="flex items-start gap-1.5 text-[11.5px] text-[var(--destructive)]">
            <Warning size={12} aria-hidden="true" className="mt-px shrink-0" />
            {error}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-start gap-x-3 gap-y-2 @[26rem]:flex-nowrap @[26rem]:justify-end @[26rem]:pl-4">
        {unsaved ? (
          <span className="shrink-0 border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--text-2)]">
            unsaved
          </span>
        ) : null}
        {env ? (
          <code className="shrink-0 border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10.5px] tracking-[0.02em] text-[var(--text-2)]">
            {env.variable}
          </code>
        ) : null}
        {hint ?? env?.hint ? <span className="flex shrink-0 items-center gap-2">{hint ?? env?.hint}</span> : null}

        {readOnly ? (
          <span className="text-sm tabular-nums text-[var(--foreground)]">{readOnly}</span>
        ) : (
          children
        )}

        {showMarker ? (
          <span data-marker-slot className="flex w-14 shrink-0 items-center justify-end">
            {provenance.kind === "custom" ? (
              <button
                type="button"
                onClick={provenance.onReset}
                className={MARKER}
                aria-label={provenance.resetLabel ?? `Reset ${label} to its default`}
              >
                Reset
              </button>
            ) : provenance.kind === "default" ? (
              <span className={`${MONO} text-[var(--text-3)]`}>Default</span>
            ) : null}
          </span>
        ) : null}
      </div>
    </div>
  );
}
