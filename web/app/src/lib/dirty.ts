import type { PasteDetail } from "@/api";
import type { DraftState } from "@/hooks/use-draft";

/**
 * "Is there anything to save?" — one comparison, not a per-control flag.
 *
 * A draft is compared against the shape it was loaded from, not against a freshly computed row: the
 * server's row stores an absolute expiry while the draft holds the seconds the person chose, and
 * recomputing that every render would make an untouched edit look dirty a second after it opened.
 * The one tolerance is the expiry (±2 s), because the baseline and the load are two calls in the same
 * mount and can straddle a second boundary.
 */
export type SavableShape = {
  title: string;
  text: string;
  language: string;
  expiresIn: number;
  burn: boolean;
  visibility: string;
  maxViews: number;
  password: string;
  clearPassword: boolean;
  photoQuality: string;
  files: Array<{ id: string; name: string; size: number; quality: string }>;
};

const qualityOf = (quality: string | undefined, origin: string | undefined): string =>
  quality ?? (origin === "efficient" ? "efficient" : "original");

export function shapeOfDraft(draft: DraftState): SavableShape {
  return {
    title: draft.title,
    text: draft.text,
    language: draft.language,
    expiresIn: draft.expiresIn,
    burn: draft.burn,
    visibility: draft.visibility,
    maxViews: draft.maxViews,
    password: draft.password,
    clearPassword: draft.clearPassword,
    photoQuality: draft.photoQuality,
    files: draft.files.map((file) => ({
      id: file.id ?? "",
      name: file.name,
      size: file.size,
      quality: qualityOf(file.quality, file.origin),
    })),
  };
}

/** The row as the editor received it, in the draft's units. `now` is the mount's clock. */
export function shapeOfPaste(paste: PasteDetail, now = Math.round(Date.now() / 1000)): SavableShape {
  return {
    title: paste.title,
    text: paste.text ?? "",
    language: paste.language,
    expiresIn: paste.expiresAt ? Math.max(0, paste.expiresAt - now) : 0,
    burn: paste.burn,
    visibility: paste.visibility ?? "private",
    maxViews: paste.maxViews ?? 0,
    password: "",
    clearPassword: false,
    photoQuality: "",
    files: (paste.files ?? []).map((file) => ({
      id: file.id,
      name: file.name,
      size: file.size,
      quality: qualityOf(undefined, file.origin),
    })),
  };
}

export function isDirty(draft: DraftState, baseline: SavableShape | null): boolean {
  if (!baseline) {
    // A new paste has something to save the moment it holds a word, a title or a file.
    return draft.title.trim() !== "" || draft.text.trim() !== "" || draft.files.length > 0;
  }
  const current = shapeOfDraft(draft);
  // `photoQuality` and the password are not on the row: they only matter through the files they
  // changed, which are compared below. The password fields are compared as the editor holds them.
  if (
    current.title !== baseline.title ||
    current.text !== baseline.text ||
    current.language !== baseline.language ||
    current.burn !== baseline.burn ||
    current.visibility !== baseline.visibility ||
    current.maxViews !== baseline.maxViews ||
    current.clearPassword !== baseline.clearPassword ||
    current.password !== baseline.password ||
    Math.abs(current.expiresIn - baseline.expiresIn) > 2
  ) {
    return true;
  }
  if (current.files.length !== baseline.files.length) return true;
  return current.files.some((file, index) => {
    const before = baseline.files[index];
    return file.id !== before.id || file.name !== before.name || file.size !== before.size || file.quality !== before.quality;
  });
}
