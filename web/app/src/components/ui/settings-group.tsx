import type { ReactNode } from "react";

/**
 * One group of settings: a bordered section with its own header.
 *
 * Settings arrive in groups in every app that has more than six of them, and every app drew the
 * section itself. This is the shape: a hairline box on `--surface`, a header row with the group's
 * name and one right-hand note (usually `Restart to change`), then the rows.
 *
 * `restart` is a shortcut for that note; `note` overrides it when the reason is different.
 */
export function SettingsGroup({
  title,
  note,
  restart = false,
  actions,
  children,
  id,
}: {
  title: string;
  note?: ReactNode;
  restart?: boolean;
  actions?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section
      id={id}
      data-slot="settings-group"
      className="border border-[var(--border)] bg-[var(--surface)]"
      aria-labelledby={id ? `${id}-title` : undefined}
    >
      <header className="flex items-baseline justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
        <h2 id={id ? `${id}-title` : undefined} className="m-0 text-sm font-semibold text-[var(--foreground)]">
          {title}
        </h2>
        {note ? (
          <span className="min-w-0 text-right text-xs text-[var(--text-2)]">{note}</span>
        ) : restart ? (
          <span className="shrink-0 font-mono text-[10.5px] uppercase leading-none tracking-[0.1em] text-[var(--text-3)]">
            Restart to change
          </span>
        ) : (
          actions ?? null
        )}
      </header>
      {children}
    </section>
  );
}
