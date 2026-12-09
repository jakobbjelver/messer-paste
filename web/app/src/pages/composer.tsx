import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FloppyDisk,
  ImageSquare,
  Lock,
  Paperclip,
  Plus,
  SquaresFour,
  Trash,
  UploadSimple,
} from "@phosphor-icons/react";
import { toast } from "sonner";

import { api, ApiError, isSessionExpiredError, type PasteDetail } from "@/api";
import { PageContainer } from "@/components/ui/page-container";
import { PageHead, MetaDot } from "@/components/page-head";
import { AppBack, expectReplace } from "@/components/back";
import { Editor } from "@/components/editor";
import { PasteOptions } from "@/components/paste-options";
import { FileGrid, PhotoGrid, type FileItem, type PhotoItem } from "@/components/attachment-grids";
import { StageStrip } from "@/components/stage-strip";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useDraft, type DraftFile, type PhotoQuality } from "@/hooks/use-draft";
import { useDraftPersistence } from "@/hooks/use-draft-persistence";
import { useWrap } from "@/hooks/use-wrap";
import { useConfig, useShareBase } from "@/hooks/use-config";
import { detectLanguage, languageLabel, type LanguageId } from "@/lib/language";
import { previewTitle } from "@/lib/title";
import { validateDraft, type FieldError } from "@/lib/validation";
import { absolute, bytes } from "@/lib/format";
import { encodePhoto, efficientName, qualityLabel } from "@/lib/image-encode";
import { stageAll } from "@/lib/stage-all";
import { stageFile, type StagedUpload } from "@/lib/upload";
import { PHOTO_VIEW_KEY, parsePhotoView, type PhotoView } from "@/lib/prefs";
import { isDirty, shapeOfPaste } from "@/lib/dirty";
import { srcSetFor } from "@/lib/photo";
import { PhotoViewer, type ViewerPhoto } from "@/components/photo-viewer";

export type ComposerMode = "create" | "edit";

const isPhoto = (mime: string) => mime.startsWith("image/");

/** A photo's choice, for a draft that has not been saved yet, or the note of a saved one. */
function qualityOf(file: DraftFile): PhotoQuality {
  if (file.quality) return file.quality;
  return file.origin === "efficient" ? "efficient" : "original";
}

function Remove({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Remove ${name}`}
      onClick={onClick}
      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center text-[var(--text-3)] hover:bg-[var(--surface-2)] hover:text-[var(--destructive)]"
    >
      <Trash size={13} aria-hidden="true" />
    </button>
  );
}

export function ComposerScreen({
  mode,
  slug,
  initial,
  duplicate,
}: {
  mode: ComposerMode;
  slug?: string;
  initial?: PasteDetail;
  duplicate?: PasteDetail;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const shareBase = useShareBase();
  const { data: config } = useConfig();
  const { draft, set, patchFile, addFiles, removeFile, reset, load, hydrate, counts } = useDraft();
  const [pending, setPending] = useState(false);
  const [staging, setStaging] = useState<{ done: number; total: number } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldError[]>([]);
  const [dragging, setDragging] = useState(false);
  const [tab, setTab] = useState<"text" | "photos" | "files">("text");
  const [viewer, setViewer] = useState<number | null>(null);
  const [wrap, setWrap] = useWrap();
  const [view, setView] = useState<PhotoView>(() =>
    parsePhotoView(typeof window === "undefined" ? null : window.localStorage.getItem(PHOTO_VIEW_KEY)),
  );
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const loadedFor = useRef<string | null>(null);

  // The server's copy fills the draft once per paste. Re-running it on every refetch (a live event,
  // a window focus) is what used to replace in-progress text and silently drop attached files.
  useEffect(() => {
    if (!initial || mode !== "edit" || !slug || loadedFor.current === slug) return;
    loadedFor.current = slug;
    load(initial);
  }, [initial, load, mode, slug]);

  // A draft belongs to a paste, not to a tab: the composer has one, each edit has its own.
  const persistence = useDraftPersistence({
    key: mode === "edit" && slug ? slug : "new",
    draft,
    serverUpdatedAt: mode === "edit" ? initial?.updatedAt : undefined,
    onHydrate: hydrate,
    enabled: !duplicate,
  });

  useEffect(() => {
    if (!duplicate) return;
    set({
      title: duplicate.title,
      text: duplicate.text,
      language: duplicate.language as LanguageId,
      expiresIn: 86_400,
      burn: false,
    });
    let cancelled = false;
    void (async () => {
      const files = await Promise.all(
        (duplicate.files ?? []).map(async (file) => {
          const response = await fetch(api.fileUrl(duplicate.slug, file.id));
          const blob = await response.blob();
          return new File([blob], file.name, { type: file.mime });
        }),
      );
      if (!cancelled && files.length > 0) addFiles(files);
    })();
    return () => {
      cancelled = true;
    };
  }, [addFiles, duplicate, set]);

  const detected = useMemo<LanguageId>(
    () =>
      draft.language === "auto"
        ? detectLanguage(draft.text, draft.files[0]?.name)
        : (draft.language as LanguageId),
    [draft.language, draft.text, draft.files],
  );

  const hasText = draft.text.trim().length > 0;
  const commitLabel = mode === "edit" ? "Save" : "Create";
  const photos = useMemo(() => draft.files.filter((file) => isPhoto(file.mime)), [draft.files]);
  const plainFiles = useMemo(() => draft.files.filter((file) => !isPhoto(file.mime)), [draft.files]);
  const activeTab = tab === "photos" && photos.length === 0 ? "text" : tab === "files" && plainFiles.length === 0 ? "text" : tab;

  const photoBytes = photos.reduce((sum, file) => sum + (file.upload?.size ?? file.size), 0);
  const fileBytes = plainFiles.reduce((sum, file) => sum + file.size, 0);

  // The row this editor opened, in the draft's units. Save is dead until something differs from it.
  const baseline = useMemo(
    () => (mode === "edit" && initial ? shapeOfPaste(initial) : null),
    // The row only changes when the server says so; a live event is not a reason to reset the baseline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, initial?.slug, initial?.updatedAt],
  );
  const dirty = isDirty(draft, baseline);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const discard = () => {
    setConfirmDiscard(false);
    persistence.clear();
    if (mode === "edit" && initial) load(initial);
    else reset();
    setTab("text");
    setFieldErrors([]);
    toast("Discarded");
  };

  const chooseView = (next: PhotoView) => {
    setView(next);
    window.localStorage.setItem(PHOTO_VIEW_KEY, next);
  };

  /**
   * A draft photo keeps both copies — the file the person attached, and the re-encoded fraction of
   * it — so switching its quality decides which one travels and loses nothing. A photo that is
   * already saved has no original to go back to, which is why its badge is a label, not a control.
   */
  const setOneQuality = (file: DraftFile, quality: PhotoQuality) => {
    if (!file.file) return;
    patchFile(file.key, { quality, upload: undefined, encode: undefined });
    if (quality === "efficient") {
      void encodePhoto(file.file).then((result) =>
        patchFile(file.key, { encode: result, upload: result.blob ?? undefined }),
      );
    }
  };

  /** One switch for the whole paste: the option converts what is already attached. */
  const setAllQuality = (quality: PhotoQuality) => {
    set({ photoQuality: quality });
    for (const file of photos) setOneQuality(file, quality);
  };

  const retry = () => {
    if (!pending) void submit();
  };

  const submit = useCallback(async () => {
    if (pending) return;
    const problems = validateDraft(draft);
    if (problems.length > 0) {
      setFieldErrors(problems);
      toast("Check the highlighted fields", { description: problems[0].message });
      const selector =
        problems[0].field === "text" ? "#paste-source" : `[data-field="${problems[0].field}"]`;
      document.querySelector<HTMLElement>(selector)?.focus();
      return;
    }
    setFieldErrors([]);
    if (!hasText && draft.files.length === 0) return;
    setPending(true);

    try {
      // 1. What actually travels: the re-encoded copy when the photo is "efficient", the file itself
      //    otherwise. A hydrated draft owns no re-encode (it is never persisted), so it is derived
      //    here, one photo at a time.
      const plan: Array<{ key: string; blob: Blob; name: string; origin?: "efficient" | "original"; uploadId?: string }> = [];
      for (const file of draft.files) {
        if (file.uploadId) continue; // already in the hopper: never sent twice
        if (!file.file) continue; // already on the server: kept by id
        let blob: Blob = file.file;
        let name = file.name;
        let origin: "efficient" | "original" | undefined;
        if (qualityOf(file) === "efficient") {
          let encoded = file.upload;
          if (!encoded) {
            const result = await encodePhoto(file.file);
            encoded = result.blob ?? undefined;
            patchFile(file.key, { encode: result, upload: encoded });
          }
          if (encoded) {
            blob = encoded;
            name = efficientName(name);
            origin = "efficient";
          }
        }
        plan.push({ key: file.key, blob, name, origin });
      }

      // 2. One request per file, two in flight. A paste that carries no bytes cannot be cut off.
      const staged = new Map<string, StagedUpload>();
      if (plan.length > 0) {
        const awaiting = draft.files.filter((file) => !file.uploadId && file.file).length;
        setStaging({ done: 0, total: awaiting });
        let finished = 0;
        const result = await stageAll(
          plan,
          (item, onProgress, signal) => stageFile(item.blob, item.name, { onProgress, origin: item.origin, signal }),
          {
            onState: (key, state) => patchFile(key, { stage: state }),
            onProgress: (key, fraction) => patchFile(key, { progress: fraction }),
            onStaged: (key, upload) => {
              staged.set(key, upload);
              finished += 1;
              setStaging({ done: finished, total: awaiting });
              patchFile(key, { uploadId: upload.id, upload: undefined });
            },
          },
        );
        if (result.failed.length > 0) {
          toast.error("Some files did not upload", {
            description: "Each one says so — retry and the rest are not sent again.",
          });
          return;
        }
      }

      // 3. The paste itself: metadata and ids, no bytes.
      const form = new FormData();
      form.append("title", draft.title);
      form.append("text", draft.text);
      form.append("language", draft.language);
      form.append("expires_in", String(draft.expiresIn));
      form.append("burn", draft.burn ? "1" : "0");
      form.append("visibility", draft.visibility);
      form.append("max_views", String(draft.maxViews));
      if (draft.password) form.append("password", draft.password);
      if (draft.clearPassword) form.append("clear_password", "1");
      for (const file of draft.files) {
        if (file.id) form.append("keep", String(file.id));
        else {
          const uploaded = staged.get(file.key) ?? (file.uploadId ? { id: file.uploadId } : null);
          if (uploaded) form.append("upload", uploaded.id);
        }
      }

      const saved =
        mode === "edit" && slug ? await api.update(slug, form) : await api.create(form);
      await queryClient.invalidateQueries({ queryKey: ["pastes"] });
      const link = `${saved.visibility === "public" ? shareBase : window.location.origin}/${saved.slug}`;
      let copied = false;
      try {
        if (!config?.copy_on_create) throw new Error("off");
        await navigator.clipboard.writeText(link);
        copied = true;
      } catch {
        /* clipboard blocked */
      }
      toast(mode === "edit" ? "Saved" : copied ? "Created · copied" : "Created");
      // The draft is now the server's copy: stop mirroring it, and let the paste page own the
      // history entry the editor was using.
      persistence.clear();
      if (mode === "create") reset();
      if (mode === "edit" && slug) expectReplace(`/${saved.slug}`);
      navigate({ to: "/$slug", params: { slug: saved.slug }, replace: mode === "edit" });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        toast("Gone · deleted elsewhere");
        navigate({ to: "/recent" });
      } else if (error instanceof ApiError && error.code === "E_UPLOAD_GONE") {
        // The hopper forgot an id (a day passed, or a save from another tab consumed it): drop them
        // all so the next press re-sends the files, and say why.
        for (const file of draft.files) if (file.uploadId) patchFile(file.key, { uploadId: undefined, stage: "queued" });
        toast.error("The uploads expired", { description: error.message });
      } else if (error instanceof ApiError && error.status === 413) {
        toast.error("Could not save the paste", { description: "It is larger than the limit." });
      } else if (error instanceof ApiError && error.field) {
        setFieldErrors([{ field: error.field as FieldError["field"], message: error.message }]);
        toast.error("Could not save the paste", { description: error.message });
      } else if (isSessionExpiredError(error)) {
        // The banner says what to do; this only stops the old vague sentence from lying about it.
        toast.error("Could not save the paste", { description: "Your Access session expired." });
      } else if (error instanceof ApiError && error.code === "E_UPLOAD_CUT") {
        // 408 is the connection, not the file: the same bytes are worth another try.
        toast.error("The upload was cut off", { description: "Retry — the files that landed stay landed." });
      } else if (error instanceof ApiError) {
        toast.error("Could not save the paste", { description: error.message });
      } else {
        toast.error("Could not save the paste", { description: "The server did not answer." });
      }
    } finally {
      setStaging(null);
      setPending(false);
    }
  }, [
    config?.copy_on_create,
    draft,
    hasText,
    mode,
    navigate,
    patchFile,
    pending,
    persistence,
    queryClient,
    reset,
    shareBase,
    slug,
  ]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        void submit();
      }
    };
    // Files pasted anywhere in the composer attach; text belongs to the focused editor, so leave it
    // alone instead of swallowing it.
    const onPaste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.length === 0) return;
      event.preventDefault();
      attach(files);
    };
    // A fast typist can beat the auto-focus (and a click on the card does not focus the textarea).
    // Take the character that landed outside a field, put it where it was meant to go, and focus.
    const onFreeKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.key.length !== 1) return;
      const active = document.activeElement as HTMLElement | null;
      if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
      if (active?.isContentEditable) return;
      const source = document.getElementById("paste-source") as HTMLTextAreaElement | null;
      if (!source) return;
      event.preventDefault();
      set({ text: `${draft.text}${event.key}` });
      source.focus();
      requestAnimationFrame(() => {
        source.selectionStart = source.selectionEnd = source.value.length;
      });
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keydown", onFreeKey);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", onFreeKey);
      window.removeEventListener("paste", onPaste);
    };
  });

  // A phone opens the keyboard the moment the editor takes focus, which covers half the screen before
  // a single word is written. A mouse keeps the caret parked where typing starts.
  const coarsePointer = useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches,
    [],
  );

  // Public links off means private, always: a draft left on "public" from an earlier session would
  // otherwise keep the burn switch disabled and explain a rule about a feature that is not here.
  useEffect(() => {
    if (config && !config.public_links && draft.visibility !== "private") {
      set({ visibility: "private" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config?.public_links]);

  // A fresh draft takes the deployment's defaults once: the expiry preset, whether it starts
  // private, and what a photo is sent as. It never overwrites something the person already chose.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !config || mode === "edit") return;
    seeded.current = true;
    set({
      expiresIn: config.default_expiry,
      visibility: config.default_visibility,
      photoQuality: config.photo_quality ?? "efficient",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, mode]);

  /** Attaching switches to the group that just grew: the person should see what they added. */
  const attach = (files: File[]) => {
    if (files.length === 0) return;
    addFiles(files);
    setTab(files.some((file) => file.type.startsWith("image/")) ? "photos" : "files");
    toast(`${files.length} ${files.length === 1 ? "file" : "files"} attached`);
  };

  const photoItems: PhotoItem[] = photos.map((file) => {
    const quality = qualityOf(file);
    return {
      key: file.key,
      name: file.name,
      src: file.url ?? (slug && file.id ? api.fileUrl(slug, file.id) : undefined),
      srcSet:
        !file.url && file.id && slug
          ? srcSetFor(file.thumbs, (width) => api.thumbUrl(slug, file.id!, width))
          : undefined,
      width: file.width,
      height: file.height,
      bytes: file.upload?.size ?? file.size,
      badge: {
        label: qualityLabel(file.encode, quality),
        onClick: file.file ? () => setOneQuality(file, quality === "efficient" ? "original" : "efficient") : undefined,
      },
      action: <Remove name={file.name} onClick={() => removeFile(file.key)} />,
      status: <StageStrip state={file.stage} progress={file.progress} onRetry={retry} />,
    };
  });

  const fileItems: FileItem[] = plainFiles.map((file) => ({
    key: file.key,
    name: file.name,
    bytes: file.size,
    action: <Remove name={file.name} onClick={() => removeFile(file.key)} />,
    status: <StageStrip state={file.stage} progress={file.progress} onRetry={retry} />,
  }));

  const viewerPhotos: ViewerPhoto[] = photos.map((file) => ({
    src: file.url ?? (slug && file.id ? api.fileUrl(slug, file.id) : ""),
    name: file.name,
    width: file.width,
    height: file.height,
    size: file.upload?.size ?? file.size,
  }));

  const tabs: Array<{ id: "text" | "photos" | "files"; label: string; count?: number }> = [
    { id: "text", label: "Text" },
    ...(photos.length > 0 ? [{ id: "photos" as const, label: "Photos", count: photos.length }] : []),
    ...(plainFiles.length > 0 ? [{ id: "files" as const, label: "Files", count: plainFiles.length }] : []),
  ];

  return (
    <PageContainer className="py-7">
      {mode === "edit" && slug ? (
        <AppBack fallbackHref={`/${slug}`} fallbackLabel="Back to the paste" />
      ) : null}
      <PageHead
        eyebrow={mode === "edit" && slug ? `Editing · ${slug}` : "Draft"}
        title={
          <input
            value={draft.title}
            onChange={(event) => set({ title: event.target.value })}
            onKeyDown={(event) => {
              // Tab out of the title lands in the text, which is what a person writing a paste wants
              // next — not the Attach button in the header.
              if (event.key !== "Tab" || event.shiftKey) return;
              const source = document.getElementById("paste-source") as HTMLTextAreaElement | null;
              if (!source) return;
              event.preventDefault();
              setTab("text");
              source.focus();
              source.selectionStart = source.selectionEnd = source.value.length;
            }}
            placeholder={previewTitle(draft.text, draft.files)}
            aria-label="Title"
            className="h-9 w-full min-w-[12ch] truncate bg-transparent font-sans text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] text-[var(--foreground)] text-ellipsis outline-none placeholder:text-[var(--text-3)]"
          />
        }
        meta={
          mode === "edit" && initial ? (
            <>
              <span>{languageLabel(detected)}</span>
              <MetaDot />
              <span>{bytes(initial.textBytes + initial.fileBytes)}</span>
              <MetaDot />
              <span>updated {absolute(initial.updatedAt)}</span>
            </>
          ) : (
            <>
              <span>{duplicate ? "Duplicate" : "New paste"}</span>
              <MetaDot />
              <span>
                expires {draft.expiresIn === 86_400 ? "in 24h" : draft.expiresIn === 3600 ? "in 1h" : draft.expiresIn === 604_800 ? "in 7d" : "never"}
              </span>
            </>
          )
        }
        actions={
          <>
            {mode === "edit" ? (
              <Link
                to="/$slug"
                params={{ slug: slug ?? "" }}
                className="inline-flex h-8 items-center border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text-2)] no-underline hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
              >
                Cancel
              </Link>
            ) : null}
            {dirty ? (
              <button
                type="button"
                onClick={() => setConfirmDiscard(true)}
                className="inline-flex h-8 cursor-pointer items-center border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--destructive)]"
              >
                Discard
              </button>
            ) : null}
            {/* Attaching lives beside the title, where it has always been: one tap, from anywhere. */}
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="inline-flex h-8 cursor-pointer items-center gap-2 border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)] hover:bg-[var(--surface-2)]"
            >
              <Paperclip size={16} aria-hidden="true" />
              Attach
            </button>
            <input
              ref={fileInput}
              type="file"
              multiple
              className="sr-only"
              onChange={(event) => {
                attach(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
          </>
        }
      />

      {config?.read_only ? (
        <div className="mb-4 flex items-start gap-2 border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-2 text-[12.5px] leading-snug text-[var(--text-2)]">
          <Lock size={14} aria-hidden="true" className="mt-px shrink-0 text-[var(--text-3)]" />
          Writes are frozen: this archive is read-only until the owner lifts it in settings.
        </div>
      ) : null}

      <div
        onDragEnter={(event) => {
          event.preventDefault();
          dragDepth.current += 1;
          setDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          dragDepth.current = 0;
          setDragging(false);
          attach(Array.from(event.dataTransfer?.files ?? []));
        }}
        data-dropzone="true"
        data-dragging={dragging ? "true" : undefined}
        className="relative"
      >
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_264px]">
          {/* One card, one set of peers: the text, the photos and the files are tabs of equal rank,
              not a body with attachments below the fold. */}
          <section
            data-section="composer-card"
            className="flex h-[46dvh] flex-col border border-[var(--border)] bg-[var(--surface)] lg:h-[420px]"
          >
            <div className="flex h-10 shrink-0 items-stretch justify-between gap-3 border-b border-[var(--border)] pl-2 pr-2">
              <div role="tablist" aria-label="Paste content" className="flex items-stretch gap-0.5">
                {tabs.map((item) => {
                  const selected = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setTab(item.id)}
                      className={`relative flex cursor-pointer items-center gap-1.5 px-2 text-xs ${
                        selected
                          ? "text-[var(--foreground)] after:absolute after:inset-x-1 after:bottom-0 after:h-0.5 after:bg-[var(--foreground)] after:content-['']"
                          : "text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
                      }`}
                    >
                      {item.label}
                      {item.count !== undefined ? (
                        <span className="min-w-4 border border-[var(--border-strong)] px-1 text-center font-mono text-[10px] leading-4 tabular-nums text-[var(--text-3)]">
                          {item.count}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <span className="flex items-center gap-1">
                {activeTab === "text" ? (
                  <>
                    <span className="flex items-center gap-1.5 pr-1 text-xs tabular-nums text-[var(--text-2)]">
                      <span>{languageLabel(detected)}</span>
                      {draft.language === "auto" ? (
                        <span className="text-[var(--text-3)]">· Auto</span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      onClick={() => setWrap(!wrap)}
                      aria-pressed={wrap}
                      aria-label={wrap ? "Wrap is on" : "Wrap is off"}
                      className={`h-7 cursor-pointer px-2 text-xs ${wrap ? "bg-[var(--surface-2)] text-[var(--foreground)]" : "text-[var(--text-2)] hover:bg-[var(--surface-2)]"}`}
                    >
                      Wrap
                    </button>
                    {hasText ? (
                      <span className="px-1 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--text-3)]">
                        UTF-8
                      </span>
                    ) : null}
                  </>
                ) : null}
                {activeTab === "photos" ? (
                  <ToggleGroup
                    value={view}
                    options={[
                      {
                        value: "compact" as const,
                        label: <SquaresFour size={14} aria-hidden="true" />,
                        ariaLabel: "Compact photos",
                      },
                      {
                        value: "preview" as const,
                        label: <ImageSquare size={14} aria-hidden="true" />,
                        ariaLabel: "Preview photos",
                      },
                    ]}
                    onChange={chooseView}
                  />
                ) : null}
              </span>
            </div>

            <div className="flex min-h-0 flex-1 flex-col">
              {activeTab === "text" ? (
                <Editor
                  id="paste-source"
                  value={draft.text}
                  onChange={(text) => set({ text })}
                  language={detected}
                  wrap={wrap}
                  placeholder="Paste or type… drop files anywhere"
                  autoFocus={!coarsePointer}
                />
              ) : null}

              {activeTab === "photos" ? (
                <div className="min-h-0 flex-1 overflow-y-auto p-2">
                  <PhotoGrid items={photoItems} view={view} onOpen={setViewer} />
                </div>
              ) : null}

              {activeTab === "files" ? (
                <div className="min-h-0 flex-1 overflow-y-auto p-2">
                  <FileGrid items={fileItems} />
                </div>
              ) : null}
            </div>

            <div className="flex h-9 shrink-0 items-center justify-between gap-3 border-t border-[var(--border)] px-3 text-[11px] tabular-nums text-[var(--text-3)]">
              <span>
                {activeTab === "text"
                  ? `${counts.lines} ${counts.lines === 1 ? "line" : "lines"} · ${bytes(counts.textBytes)}`
                  : activeTab === "photos"
                    ? `${photos.length} ${photos.length === 1 ? "photo" : "photos"} · ${bytes(photoBytes)}`
                    : `${plainFiles.length} ${plainFiles.length === 1 ? "file" : "files"} · ${bytes(fileBytes)}`}
              </span>
              <span className="flex items-center gap-2">
                {activeTab !== "text" ? (
                  <button
                    type="button"
                    onClick={() =>
                      (activeTab === "photos" ? photos : plainFiles).forEach((file) => removeFile(file.key))
                    }
                    className="h-7 cursor-pointer px-1 text-[11px] text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
                  >
                    Clear
                  </button>
                ) : null}
                <span>
                  {bytes(counts.textBytes + counts.fileBytes)}
                  {counts.fileBytes > 0 ? " total" : null}
                </span>
              </span>
            </div>
          </section>

          <PasteOptions
            draft={draft}
            set={(patch) => {
              if (fieldErrors.length > 0) setFieldErrors([]);
              set(patch);
            }}
            detected={detected}
            pending={pending}
            ctaLabel={staging ? `Uploading ${staging.done}/${staging.total}` : commitLabel}
            ctaIcon={mode === "edit" ? <FloppyDisk size={16} /> : <Plus size={16} weight="bold" />}
            onSubmit={() => void submit()}
            disabled={!dirty}
            locked={initial?.locked}
            errors={fieldErrors}
            // Undefined while the config is in flight, so the four built-in presets hold the row's
            // height instead of collapsing to nothing and shifting the page when it lands.
            expiryChoices={
              config
                ? config.expiry_choices.map((choice) => ({
                    value: choice.seconds,
                    label: choice.seconds === 0 ? null : choice.label,
                  }))
                : undefined
            }
            publicLinks={config?.public_links ?? false}
            burnEnabled={config?.burn_enabled ?? true}
            passwordRequired={config?.password_required ?? false}
            readOnly={config?.read_only ?? false}
            onPhotoQuality={setAllQuality}
          />
        </div>

        {dragging ? (
          <div className="pointer-events-none absolute inset-0 grid place-items-center border border-dashed border-[var(--border-strong)] bg-[color-mix(in_oklab,var(--surface)_82%,transparent)]">
            <span className="flex items-center gap-2 text-sm text-[var(--foreground)]">
              <UploadSimple size={18} aria-hidden="true" />
              Drop to attach
            </span>
          </div>
        ) : null}
      </div>

      <PhotoViewer photos={viewerPhotos} index={viewer} onClose={() => setViewer(null)} onIndex={setViewer} />
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard these changes?"
        body={
          mode === "edit"
            ? "The editor goes back to what is stored, and the local copy of this draft is deleted."
            : "The draft and its attachments are deleted."
        }
        confirmLabel="Discard"
        danger
        onConfirm={discard}
        onCancel={() => setConfirmDiscard(false)}
      />
    </PageContainer>
  );
}

export function ComposerPage() {
  const { duplicate } = useSearch({ from: "/" });
  const { data } = useQuery({
    queryKey: ["paste", duplicate ?? "none"],
    queryFn: () => api.get(duplicate as string),
    enabled: Boolean(duplicate),
  });
  return <ComposerScreen mode="create" duplicate={duplicate ? data : undefined} />;
}
