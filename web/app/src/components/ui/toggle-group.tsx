import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The family's segmented control, and the only one: one `border-strong` grid, 32 px cells,
 * `aria-pressed`, and a 2 px accent rule under the chosen cell — the shape the composer's Expires
 * presets already use. Every segmented control in this app is this component, so none of them can
 * drift into a second look.
 *
 * A cell carries its name in `aria-label` and nothing in a native `title`: cell labels are one word
 * ("Efficient"), and an icon pair is explained by the `InfoTip` beside the group. A tooltip on the
 * cell itself would fight the tap it is meant to explain — on a phone the hybrid tooltip is a
 * popover, so one tap would change the view and open a card.
 */
export type ToggleOption<T extends string | number> = {
  value: T;
  label: ReactNode;
  /** The accessible name. An icon cell has no text of its own. */
  ariaLabel: string;
  disabled?: boolean;
};

export function ToggleGroup<T extends string | number>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: ReadonlyArray<ToggleOption<T>>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      className={cn("grid border border-[var(--border-strong)]", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            aria-label={option.ariaLabel}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={`relative grid h-8 cursor-pointer place-items-center border-r border-[var(--border-strong)] px-2 text-[11px] font-medium uppercase tracking-[0.06em] last:border-r-0 disabled:cursor-not-allowed disabled:opacity-40 ${
              selected
                ? "bg-[color-mix(in_oklab,var(--primary)_10%,transparent)] text-[var(--foreground)] after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-[var(--primary)] after:content-['']"
                : "bg-[var(--surface)] text-[var(--text-2)] hover:bg-[var(--surface-2)]"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
