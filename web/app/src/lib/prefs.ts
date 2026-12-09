/**
 * Small preferences the person sets once and expects to find again. They live here, not in a
 * component, so the composer and the paste page cannot disagree about them.
 */
export const WRAP_KEY = "mpaste:wrap";

/**
 * Wrap is one preference: stored wins, and the first visit follows the phone/desktop line the
 * composer already drew (a phone wraps, a wide screen numbers its lines).
 */
export function parseWrap(raw: string | null, narrow: boolean): boolean {
  if (raw === "1") return true;
  if (raw === "0") return false;
  return narrow;
}

export type PhotoView = "compact" | "preview";

/**
 * Two keys, because the two surfaces do different jobs. The composer is arranging ten photos and
 * wants them small, so it starts compact; the reader is looking at them and wants them big, so it
 * starts in preview. One key would force one of the two to open in the wrong shape.
 */
export const PHOTO_VIEW_KEY = "mpaste:photoView";
export const READ_VIEW_KEY = "mpaste:readView";

/** Unknown or absent means the surface's own default, never a silent third state. */
export function parsePhotoView(raw: string | null, fallback: PhotoView = "compact"): PhotoView {
  if (raw === "preview" || raw === "compact") return raw;
  return fallback;
}
