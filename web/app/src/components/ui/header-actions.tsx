import type { ComponentType, ReactNode } from "react";
import { GearSix, Moon, Sun } from "@phosphor-icons/react/dist/ssr";

/**
 * The shell's actions cluster: the settings gear, the theme toggle, then anything the page adds.
 *
 * The gear is the shape every app has and every app drew differently — some filled it when Settings
 * was open, some gave it the nav underline, some left it inert (canon §22 says a chrome route selects
 * its own opener and never a root nav item). This block is the one treatment: 32 px outlined, the
 * gear in `--text-2`, and when Settings is active the canon's selected state — accent tint + the 2 px
 * rule on the leading edge — plus `aria-current="page"` so the state is not colour-only.
 *
 * Presentational: the app supplies the href and its router's link component, exactly like `AppShell`.
 */

type LinkLike = ComponentType<{
  href: string;
  className?: string;
  "aria-current"?: "page";
  "aria-label"?: string;
  children: ReactNode;
}>;

export type HeaderActionsProps = {
  /** The settings route. Without it the cluster is the theme toggle and the children. */
  settings?: { href: string; label?: string };
  /** The current route, so the gear can carry the selected state (§22). */
  active?: string;
  dark: boolean;
  onToggleTheme: () => void;
  linkComponent?: LinkLike;
  children?: ReactNode;
  className?: string;
};

const isActive = (href: string, active?: string) =>
  Boolean(active) && (active === href || active!.startsWith(href.replace(/\/$/, "") + "/"));

export function HeaderActions({
  settings,
  active,
  dark,
  onToggleTheme,
  linkComponent,
  children,
  className,
}: HeaderActionsProps) {
  const Link = (linkComponent ?? "a") as LinkLike;
  const on = settings ? isActive(settings.href, active) : false;

  return (
    <div data-slot="header-actions" className={["flex shrink-0 items-center gap-2", className ?? ""].join(" ").trim()}>
      {settings ? (
        <Link
          href={settings.href}
          aria-label={settings.label ?? "Settings"}
          aria-current={on ? "page" : undefined}
          className={[
            "relative grid size-8 shrink-0 place-items-center border transition-colors duration-150",
            on
              ? "border-[var(--border-strong)] bg-primary/10 text-[var(--foreground)] after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-primary"
              : "border-border bg-[var(--surface)] text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]",
          ].join(" ")}
        >
          <GearSix aria-hidden="true" className="size-4" />
        </Link>
      ) : null}
      <button
        type="button"
        data-slot="theme-toggle"
        data-dark={dark ? "" : undefined}
        aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
        onClick={onToggleTheme}
        className="grid size-8 shrink-0 cursor-pointer place-items-center border border-border bg-[var(--surface)] text-[var(--foreground)] transition-[background-color,border-color,color] duration-150 hover:bg-[var(--surface-2)]"
      >
        {dark ? <Moon aria-hidden="true" className="size-4" /> : <Sun aria-hidden="true" className="size-4" />}
      </button>
      {children}
    </div>
  );
}
