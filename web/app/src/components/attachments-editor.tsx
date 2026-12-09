import { useState, type ReactNode } from "react";
import { FileText, ImageSquare, Plus, SquaresFour, Trash, Warning } from "@phosphor-icons/react";

import { api } from "@/api";
import { bytes } from "@/lib/format";
import { srcSetFor } from "@/lib/photo";
import { qualityLabel } from "@/lib/image-encode";
import type { DraftFile, PhotoQuality } from "@/hooks/use-draft";
import type { PhotoView } from "@/lib/prefs";
import { Photo } from "@/components/photo";
import { PhotoViewer, type ViewerPhoto } from "@/components/photo-viewer";

/** One section header: a name, one fact about it, and the controls that belong to it. */
function SectionHead({ label, meta, children }: { label: string; meta: string; children?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-2">
      <span className="m-label">{label}</span>
      <span className="font-mono text-[10.5px] tabular-nums text-[var(--text-3)]">{meta}</span>
      <span className="ml-auto flex items-center gap-1.5">{children}</span>
    </div>
  );
}

/** A 28 px segmented pair, the same height and border as the composer's own Wrap control. */
function Segment({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center border border-[var(--border-strong)] ${
        active
          ? "bg-[var(--surface-2)] text-[var(--foreground)]"
          : "bg-[var(--surface)] text-[var(--text-3)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
      }`}
    >
      {children}
    </button>
  );
}

function TextToggle({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`h-7 cursor-pointer px-2 text-[11px] ${
        active
          ? "bg-[var(--surface-2)] text-[var(--foreground)]"
          : "text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
      }`}
    >
      {label}
    </button>
  );
}

function Remove({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Remove ${name}`}
      onClick={onClick}
      className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center text-[var(--text-3)] hover:bg-[var(--surface-2)] hover:text-[var(--destructive)]"
    >
      <Trash size={13} aria-hidden="true" />
    </button>
  );
}

/** The upload's own state, inside the card: a hairline while it travels, a word when it stops. */
function StageStrip({ file, onRetry }: { file: DraftFile; onRetry?: () => void }) {
  if (!file.stage || file.stage === "staged") return null;
  if (file.stage === "failed") {
    return (
      <span className="mt-1 flex items-center gap-1 text-[10px] text-[var(--destructive)]">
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
  const percent = Math.round((file.progress ?? 0) * 100);
  return (
    <span className="mt-1 flex items-center gap-1.5">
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

export function PhotoSection({
  files,
  view,
  onView,
  quality,
  onQuality,
  onQualityAll,
  onToggleQuality,
  onRemove,
  onRetry,
  slug,
}: {
  files: DraftFile[];
  view: PhotoView;
  onView: (view: PhotoView) => void;
  quality: PhotoQuality;
  onQuality: (quality: PhotoQuality) => void;
  onQualityAll: (quality: PhotoQuality) => void;
  onToggleQuality: (key: string) => void;
  onRemove: (key: string) => void;
  onRetry?: (key: string) => void;
  slug?: string;
}) {
  const [viewer, setViewer] = useState<number | null>(null);
  if (files.length === 0) return null;

  const srcOf = (file: DraftFile) => file.url ?? (slug && file.id ? api.fileUrl(slug, file.id) : undefined);
  const total = files.reduce((sum, file) => sum + (file.upload?.size ?? file.size), 0);
  const mixed = files.some((file) => (file.quality ?? "original") !== quality);
  const viewerPhotos: ViewerPhoto[] = files.map((file) => ({
    src: srcOf(file) ?? "",
    name: file.name,
    width: file.width,
    height: file.height,
    size: file.upload?.size ?? file.size,
  }));

  return (
    <section data-section="photos" className="border border-[var(--border)] bg-[var(--surface)] p-3">
      <SectionHead label="Photos" meta={`${files.length} · ${bytes(total)}`}>
        <span className="flex items-center border border-[var(--border-strong)]">
          <TextToggle active={quality === "efficient"} onClick={() => onQuality("efficient")} label="Efficient" />
          <TextToggle active={quality === "original"} onClick={() => onQuality("original")} label="Original" />
        </span>
        {mixed ? (
          <button
            type="button"
            onClick={() => onQualityAll(quality)}
            className="h-7 cursor-pointer px-1.5 text-[11px] text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
          >
            Make all {quality}
          </button>
        ) : null}
        <span className="flex items-center gap-px">
          <Segment active={view === "compact"} onClick={() => onView("compact")} label="Compact photos">
            <SquaresFour size={14} aria-hidden="true" />
          </Segment>
          <Segment active={view === "preview"} onClick={() => onView("preview")} label="Preview photos">
            <ImageSquare size={14} aria-hidden="true" />
          </Segment>
        </span>
      </SectionHead>

      <div
        data-photo-grid={view}
        className={view === "compact" ? "grid grid-cols-2 gap-2 sm:grid-cols-3" : "grid grid-cols-1 gap-2"}
      >
        {files.map((file, index) => {
          const src = srcOf(file);
          const sent = file.upload?.size ?? file.size;
          const label = file.quality ? qualityLabel(file.encode, file.quality) : "ORIGINAL";
          return (
            <figure
              key={file.key}
              data-file-card={file.key}
              className="m-0 grid overflow-hidden border border-[var(--border)] bg-[var(--surface-2)]"
            >
              {view === "compact" ? (
                <button
                  type="button"
                  onClick={() => setViewer(index)}
                  aria-label={`Open ${file.name} full size`}
                  className="relative block w-full cursor-zoom-in outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ring)]"
                >
                  {src ? (
                    <img
                      src={src}
                      alt={file.name}
                      loading="lazy"
                      decoding="async"
                      className="block aspect-square w-full object-cover"
                    />
                  ) : (
                    <span className="grid aspect-square w-full place-items-center text-[var(--text-3)]">
                      <ImageSquare size={20} aria-hidden="true" />
                    </span>
                  )}
                </button>
              ) : src ? (
                <Photo
                  src={src}
                  srcSet={
                    !file.url && file.id && slug
                      ? srcSetFor(file.thumbs, (width) => api.thumbUrl(slug, file.id!, width))
                      : undefined
                  }
                  name={file.name}
                  width={file.width}
                  height={file.height}
                  onOpen={() => setViewer(index)}
                />
              ) : null}

              <figcaption className="flex min-w-0 items-center gap-1.5 border-t border-[var(--border)] bg-[var(--surface)] px-1.5 py-1">
                <button
                  type="button"
                  onClick={() => onToggleQuality(file.key)}
                  aria-label={`${file.name}: send as ${file.quality === "efficient" ? "original" : "efficient"}`}
                  className="min-w-0 shrink cursor-pointer truncate font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-3)] hover:text-[var(--foreground)]"
                >
                  {label}
                </button>
                <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-[var(--text-3)]">
                  {bytes(sent)}
                </span>
                <Remove name={file.name} onClick={() => onRemove(file.key)} />
              </figcaption>
              {file.stage && file.stage !== "staged" ? (
                <div className="px-1.5 pb-1">
                  <StageStrip file={file} onRetry={onRetry ? () => onRetry(file.key) : undefined} />
                </div>
              ) : null}
            </figure>
          );
        })}
      </div>

      <PhotoViewer photos={viewerPhotos} index={viewer} onClose={() => setViewer(null)} onIndex={setViewer} />
    </section>
  );
}

export function FileSection({
  files,
  onRemove,
  onAttach,
  onRetry,
}: {
  files: DraftFile[];
  onRemove: (key: string) => void;
  onAttach: () => void;
  onRetry?: (key: string) => void;
}) {
  const total = files.reduce((sum, file) => sum + file.size, 0);
  return (
    <section data-section="files" className="border border-[var(--border)] bg-[var(--surface)] p-3">
      <SectionHead label="Files" meta={`${files.length} · ${bytes(total)}`}>
        <button
          type="button"
          onClick={onAttach}
          className="inline-flex h-7 cursor-pointer items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[11px] text-[var(--foreground)] hover:bg-[var(--surface-2)]"
        >
          <Plus size={13} aria-hidden="true" />
          Attach
        </button>
      </SectionHead>

      {files.length === 0 ? (
        <p className="m-0 text-[12px] leading-snug text-[var(--text-3)]">
          Drop files anywhere on this page, or attach them here. Photos go to the section above.
        </p>
      ) : (
        <div data-file-grid="true" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {files.map((file) => (
            <figure
              key={file.key}
              data-file-card={file.key}
              className="m-0 flex h-[104px] flex-col overflow-hidden border border-[var(--border)] bg-[var(--surface-2)] p-2"
            >
              <span className="flex min-h-0 flex-1 items-start gap-2">
                <FileText size={18} aria-hidden="true" className="mt-px shrink-0 text-[var(--text-2)]" />
                <span className="line-clamp-3 min-w-0 flex-1 break-all text-[12px] leading-snug text-[var(--foreground)]">
                  {file.name}
                </span>
              </span>
              <figcaption className="mt-1 flex items-center gap-1.5">
                <span className="font-mono text-[10px] tabular-nums text-[var(--text-3)]">{bytes(file.size)}</span>
                <Remove name={file.name} onClick={() => onRemove(file.key)} />
              </figcaption>
              {file.stage && file.stage !== "staged" ? (
                <StageStrip file={file} onRetry={onRetry ? () => onRetry(file.key) : undefined} />
              ) : null}
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}
