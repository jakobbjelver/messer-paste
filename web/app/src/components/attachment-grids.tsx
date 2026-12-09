import type { ReactNode } from "react";
import { FileText, ImageSquare } from "@phosphor-icons/react";

import { bytes } from "@/lib/format";
import type { PhotoView } from "@/lib/prefs";
import { InfoTip } from "@/components/ui/info-tip";
import {
  HybridTooltip,
  HybridTooltipContent,
  HybridTooltipProvider,
  HybridTooltipTrigger,
} from "@/components/ui/hybrid-tooltip";
import { Photo } from "@/components/photo";

/**
 * The two attachment grids, shared by the composer and the reader so a photo and a file look like the
 * same kind of object in both places. Compact is 3-up on a phone and 4-up from `sm`; preview is one
 * photo per row at up to 60 vh, which is the whole point of the toggle — the two views must not look
 * like the same thing. A file is a dense tile: glyph, one truncated line, its size.
 */

export type PhotoBadge = {
  label: string;
  /** Absent when the choice can no longer be made (a saved photo keeps the bytes it has). */
  onClick?: () => void;
  hint?: ReactNode;
};

export type PhotoItem = {
  key: string;
  name: string;
  src?: string;
  srcSet?: string;
  width?: number;
  height?: number;
  bytes: number;
  badge?: PhotoBadge;
  /** Remove in the composer, download in the reader. */
  action?: ReactNode;
  /** The upload's state, under the caption. */
  status?: ReactNode;
};

export function SectionHeader({
  label,
  meta,
  children,
}: {
  label: string;
  meta?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-2 flex h-8 items-center gap-2">
      <span className="m-label">{label}</span>
      {meta ? <span className="font-mono text-[10.5px] tabular-nums text-[var(--text-3)]">{meta}</span> : null}
      <span className="ml-auto flex items-center gap-1.5">{children}</span>
    </div>
  );
}

export function PhotoGrid({
  items,
  view,
  onOpen,
}: {
  items: PhotoItem[];
  view: PhotoView;
  onOpen: (index: number) => void;
}) {
  return (
    <div
      data-photo-grid={view}
      className={
        view === "compact" ? "grid grid-cols-3 gap-1.5 sm:grid-cols-4" : "grid grid-cols-1 gap-2"
      }
    >
      {items.map((item, index) => (
        <figure
          key={item.key}
          data-file-card={item.key}
          className="m-0 grid min-w-0 overflow-hidden border border-[var(--border)] bg-[var(--surface-2)]"
        >
          {view === "compact" ? (
            <button
              type="button"
              onClick={() => onOpen(index)}
              aria-label={`Open ${item.name} full size`}
              className="relative block w-full cursor-zoom-in outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ring)]"
            >
              {item.src ? (
                <img
                  src={item.src}
                  alt={item.name}
                  loading="lazy"
                  decoding="async"
                  className="block aspect-square w-full object-cover"
                />
              ) : (
                <span className="grid aspect-square w-full place-items-center text-[var(--text-3)]">
                  <ImageSquare size={18} aria-hidden="true" />
                </span>
              )}
            </button>
          ) : item.src ? (
            <Photo
              src={item.src}
              srcSet={item.srcSet}
              name={item.name}
              width={item.width}
              height={item.height}
              onOpen={() => onOpen(index)}
              className="max-h-[60vh]"
            />
          ) : null}

          <figcaption className="flex min-w-0 items-center gap-1 border-t border-[var(--border)] bg-[var(--surface)] px-1 py-0.5">
            {item.badge ? <BadgeButton badge={item.badge} /> : null}
            <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-[var(--text-3)]">
              {bytes(item.bytes)}
            </span>
            {item.action}
          </figcaption>
          {item.status ? <div className="px-1 pb-1">{item.status}</div> : null}
        </figure>
      ))}
    </div>
  );
}

function BadgeButton({ badge }: { badge: PhotoBadge }) {
  const hint = badge.hint ? <InfoTip text={badge.hint} label={`About ${badge.label}`} className="-my-0.5 size-6" /> : null;
  if (!badge.onClick) {
    return (
      <span className="flex min-w-0 items-center">
        <span className="min-w-0 truncate font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-3)]">
          {badge.label}
        </span>
        {hint}
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-center">
      <button
        type="button"
        onClick={badge.onClick}
        aria-label={`Send ${badge.label === "EFFICIENT" ? "as original" : "as efficient"}`}
        className="min-w-0 shrink cursor-pointer truncate font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-3)] hover:text-[var(--foreground)]"
      >
        {badge.label}
      </button>
      {hint}
    </span>
  );
}

export type FileItem = {
  key: string;
  name: string;
  bytes: number;
  /** Opens the file. Absent in the composer, where a file is not served yet. */
  href?: string;
  action?: ReactNode;
  status?: ReactNode;
};

export function FileGrid({ items }: { items: FileItem[] }) {
  return (
    <HybridTooltipProvider>
      <div data-file-grid="true" className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">
        {items.map((item) => (
          <FileCard key={item.key} item={item} />
        ))}
      </div>
    </HybridTooltipProvider>
  );
}

function FileCard({ item }: { item: FileItem }) {
  const body = (
    <>
      <span className="flex min-w-0 items-start gap-1.5">
        <FileText size={14} aria-hidden="true" className="mt-px shrink-0 text-[var(--text-3)]" />
        <span className="line-clamp-2 min-w-0 flex-1 break-all text-[11.5px] leading-[1.25] text-[var(--foreground)]">
          {item.name}
        </span>
      </span>
      <span className="mt-1 flex items-center gap-1">
        <span className="font-mono text-[10px] tabular-nums text-[var(--text-3)]">{bytes(item.bytes)}</span>
        <span className="ml-auto flex items-center">{item.action}</span>
      </span>
      {item.status ? <span className="block">{item.status}</span> : null}
    </>
  );

  const className =
    "flex h-[64px] min-w-0 flex-col justify-start overflow-hidden border border-[var(--border)] bg-[var(--surface-2)] p-1.5 no-underline";

  return (
    <figure data-file-card={item.key} className={`m-0 ${className}`}>
      {/* The tile is narrow, so the name is clipped — the tooltip is the full name, never a `title`. */}
      <HybridTooltip>
        <HybridTooltipTrigger asChild>
          {item.href ? (
            <a
              href={item.href}
              target="_blank"
              rel="noopener"
              aria-label={`Open ${item.name}`}
              className="flex min-w-0 flex-1 flex-col justify-start text-[var(--foreground)] outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
            >
              {body}
            </a>
          ) : (
            <span className="flex min-w-0 flex-1 flex-col justify-start" tabIndex={-1}>
              {body}
            </span>
          )}
        </HybridTooltipTrigger>
        <HybridTooltipContent
          side="top"
          align="start"
          sideOffset={6}
          className="max-w-[280px] break-all border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1.5 text-[11.5px] leading-snug text-[var(--text-2)] shadow-[var(--shadow-pop)]"
        >
          {item.name}
        </HybridTooltipContent>
      </HybridTooltip>
    </figure>
  );
}
