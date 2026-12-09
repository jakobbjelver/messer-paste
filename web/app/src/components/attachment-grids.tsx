import type { ReactNode } from "react";
import { ImageSquare } from "@phosphor-icons/react";

import { bytes } from "@/lib/format";
import { fileLook } from "@/lib/file-icon";
import type { PhotoView } from "@/lib/prefs";
import {
  HybridTooltip,
  HybridTooltipContent,
  HybridTooltipProvider,
  HybridTooltipTrigger,
} from "@/components/ui/hybrid-tooltip";
import { Photo } from "@/components/photo";

/**
 * The two attachment grids, shared by the composer and the reader so a photo and a file are the same
 * size in both places: four cells across on a phone, six from `sm`. A photo is a square crop; a file
 * is the same cell whose content is the type's glyph and its name, tinted by `lib/file-icon`.
 *
 * The caption carries the badge, the size and the action in one 20 px row, and an upload's state
 * joins that row rather than opening a second one — a queued file used to draw an empty strip under
 * the caption, which read as a broken bar.
 */

export type PhotoBadge = {
  label: string;
  /** Absent when the choice can no longer be made (a saved photo keeps the bytes it has). */
  onClick?: () => void;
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
  status?: ReactNode;
};

export type FileItem = {
  key: string;
  name: string;
  mime?: string;
  bytes: number;
  /** Opens the file. Absent in the composer, where a file is not served yet. */
  href?: string;
  action?: ReactNode;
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

const GRID = "grid grid-cols-4 gap-1.5 sm:grid-cols-6";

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
      className={view === "compact" ? GRID : "grid grid-cols-1 gap-2"}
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
                  <ImageSquare size={16} aria-hidden="true" />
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

          <figcaption className="flex h-7 min-w-0 items-center gap-1 border-t border-[var(--border)] bg-[var(--surface)] px-1.5">
            {item.badge ? <Badge badge={item.badge} /> : null}
            <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-[var(--text-3)]">
              {bytes(item.bytes)}
            </span>
            {item.action}
          </figcaption>
          {item.status ? (
            <div className="min-w-0 bg-[var(--surface)] px-1.5 pb-1">{item.status}</div>
          ) : null}
        </figure>
      ))}
    </div>
  );
}

function Badge({ badge }: { badge: PhotoBadge }) {
  if (!badge.onClick) {
    return (
      <span className="min-w-0 truncate font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-3)]">
        {badge.label}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={badge.onClick}
      aria-label={`${badge.label}: switch this photo's quality`}
      className="min-w-0 shrink cursor-pointer truncate font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-3)] hover:text-[var(--foreground)]"
    >
      {badge.label}
    </button>
  );
}

export function FileGrid({ items }: { items: FileItem[] }) {
  return (
    <HybridTooltipProvider>
      <div data-file-grid="true" className={GRID}>
        {items.map((item) => (
          <FileCard key={item.key} item={item} />
        ))}
      </div>
    </HybridTooltipProvider>
  );
}

function FileCard({ item }: { item: FileItem }) {
  const look = fileLook(item.name, item.mime);
  const Glyph = look.Icon;

  const body = (
    <>
      <span className="grid min-h-0 flex-1 place-items-center">
        <Glyph size={22} aria-hidden="true" className={look.className} />
      </span>
      <span className="line-clamp-2 min-w-0 break-all text-center text-[10.5px] leading-[1.2] text-[var(--foreground)]">
        {item.name}
      </span>
      <span className="mt-0.5 flex h-7 items-center justify-center gap-1">
        <span className="font-mono text-[10px] tabular-nums text-[var(--text-3)]">{bytes(item.bytes)}</span>
        {item.action}
      </span>
      {item.status ? <span className="mt-0.5 block">{item.status}</span> : null}
    </>
  );

  return (
    <figure
      data-file-card={item.key}
      className="m-0 flex aspect-square min-w-0 flex-col overflow-hidden border border-[var(--border)] bg-[var(--surface-2)] p-1.5"
    >
      {/* The cell is narrow, so the name is clipped — the tooltip is the full name, never a `title`. */}
      <HybridTooltip>
        <HybridTooltipTrigger asChild>
          {item.href ? (
            <a
              href={item.href}
              target="_blank"
              rel="noopener"
              aria-label={`Open ${item.name}`}
              className="flex min-h-0 flex-1 flex-col justify-between text-[var(--foreground)] no-underline outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
            >
              {body}
            </a>
          ) : (
            <span className="flex min-h-0 flex-1 flex-col justify-between" tabIndex={-1}>
              {body}
            </span>
          )}
        </HybridTooltipTrigger>
        <HybridTooltipContent
          side="top"
          align="center"
          sideOffset={6}
          className="max-w-[280px] break-all border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1.5 text-[11.5px] leading-snug text-[var(--text-2)] shadow-[var(--shadow-pop)]"
        >
          {item.name}
        </HybridTooltipContent>
      </HybridTooltip>
    </figure>
  );
}
