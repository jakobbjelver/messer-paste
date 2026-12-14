"use client";

import type { ReactNode } from "react";

export type SettingsPageProps = {
  eyebrow?: ReactNode;
  title: string;
  description?: ReactNode;
  /** The mono line under the title. Without it the counts below compose it. */
  meta?: ReactNode;
  /** Rows whose draft differs from the server. The bar exists only while this is > 0. */
  unsaved?: number;
  /** Rows whose stored value differs from the built-in default. */
  changed?: number;
  /** Rows pinned by the environment. */
  env?: number;
  pending?: boolean;
  onSave: () => void;
  onDiscard: () => void;
  saveLabel?: string;
  children: ReactNode;
  className?: string;
};

/**
 * A settings page whose values live behind one Save.
 *
 * The shape is Messer Paste's page — the one the estate named as the reference — not a thinner
 * version of it: the eyebrow, the mono count line (`N unsaved · N changed here · N from the
 * environment`), the groups as their own bordered sections, and a bar that appears **only while
 * something is unsaved**. The previous block was a subset (always-on bar, one undivided box), which
 * is why four apps rebuilt it and one fought it with `!important` inside a 440 px panel.
 *
 * The wrapper is a container (`@container`), so `SettingsRow` collapses on the space it is given
 * rather than on the viewport: the same page works full width and inside a panel.
 */
export function SettingsPage({
  eyebrow,
  title,
  description,
  meta,
  unsaved = 0,
  changed,
  env,
  pending = false,
  onSave,
  onDiscard,
  saveLabel = "Save changes",
  children,
  className,
}: SettingsPageProps) {
  const dirty = unsaved > 0;
  const counts = meta ?? (
    <>
      {dirty ? (
        <>
          <span>{unsaved} unsaved</span>
          <Dot />
        </>
      ) : null}
      {typeof changed === "number" ? (
        <>
          <span>{changed} changed here</span>
          <Dot />
        </>
      ) : null}
      {typeof env === "number" ? <span>{env} from the environment</span> : null}
    </>
  );

  return (
    <div data-slot="settings-page" className={["@container grid gap-6", className ?? ""].join(" ").trim()}>
      <header data-slot="settings-page-head" className="grid gap-1">
        {eyebrow ? (
          <span className="font-mono text-[10.5px] uppercase leading-none tracking-[0.1em] text-[var(--text-3)]">
            {eyebrow}
          </span>
        ) : null}
        {/* No size here: the canon's base sets h1 (Golos display). A block that re-sizes it is drift. */}
        <h1 className="m-0">{title}</h1>
        {description ? <p className="m-0 text-sm text-[var(--text-2)]">{description}</p> : null}
        {counts ? (
          <p data-slot="settings-page-meta" className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] tabular-nums text-[var(--text-3)]">
            {counts}
          </p>
        ) : null}
      </header>

      <div data-slot="settings-page-body" className="grid gap-6">
        {children}
      </div>

      {dirty ? (
        <div
          data-slot="settings-page-bar"
          className="sticky bottom-0 z-10 -mx-4 flex items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 pb-[calc(12px+env(safe-area-inset-bottom))] md:-mx-6 md:px-6"
        >
          <span className="text-[11px] tabular-nums text-[var(--text-2)]" aria-live="polite">
            {unsaved} unsaved {unsaved === 1 ? "change" : "changes"}
          </span>
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDiscard}
              disabled={pending}
              className="inline-flex h-8 items-center border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text-2)] transition-colors duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--foreground)] disabled:opacity-50"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={onSave}
              disabled={pending}
              className="inline-flex h-8 items-center gap-2 bg-primary px-3 text-sm font-medium text-[var(--primary-foreground)] transition-colors duration-150 hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending ? "Saving…" : saveLabel}
            </button>
          </span>
        </div>
      ) : null}
    </div>
  );
}

function Dot() {
  return (
    <span aria-hidden="true" className="text-[var(--text-3)]">
      ·
    </span>
  );
}
