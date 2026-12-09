/**
 * The "efficient" photo: 2048 px on the long edge, JPEG q 0.82, EXIF gone.
 *
 * A paste is a reference, not an archive. A 4.2 MB camera JPEG that becomes a 600 KB one is the
 * difference between an upload that finishes on a phone uplink and one that does not — and the
 * metadata it drops is mostly a GPS position. It is a transfer choice, not a storage downgrade: the
 * server still writes its 1024/2048 derivatives from whatever arrived.
 *
 * Rules that matter:
 * - only JPEG/HEIC are eligible. A PNG is usually a screenshot whose alpha must survive, and the
 *   server already writes PNG derivatives for those.
 * - orientation is baked into the pixels (`imageOrientation: "from-image"`), because a re-encode
 *   that ignores the EXIF tag produces a sideways photo — iOS stores portrait as landscape pixels.
 * - it never throws. Every failure is a reason the badge can print, and the original goes instead.
 */
export type EncodeReason = "ok" | "ineligible" | "undecodable" | "small" | "no-win";

export type EncodeResult = {
  blob: Blob | null;
  reason: EncodeReason;
  width?: number;
  height?: number;
};

export const MAX_EDGE = 2048;
export const QUALITY = 0.82;

const ELIGIBLE = /^image\/(jpeg|jpg|heic|heif)$/i;

/** The scale one photo needs, so the rule is testable without a browser. */
export function scaleFor(width: number, height: number, maxEdge = MAX_EDGE): { width: number; height: number; scale: number } {
  const longest = Math.max(width, height);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scale,
  };
}

export async function encodePhoto(file: File, maxEdge = MAX_EDGE, quality = QUALITY): Promise<EncodeResult> {
  if (!ELIGIBLE.test(file.type)) return { blob: null, reason: "ineligible" };
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
    return { blob: null, reason: "undecodable" };
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // HEIC outside Safari, a truncated file: the original is still a valid attachment.
    return { blob: null, reason: "undecodable" };
  }
  try {
    const target = scaleFor(bitmap.width, bitmap.height, maxEdge);
    if (target.scale === 1 && file.size < 1_000_000) return { blob: null, reason: "small" };
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext("2d");
    if (!context) return { blob: null, reason: "undecodable" };
    context.drawImage(bitmap, 0, 0, target.width, target.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return { blob: null, reason: "no-win", width: target.width, height: target.height };
    return { blob, reason: "ok", width: target.width, height: target.height };
  } catch {
    return { blob: null, reason: "undecodable" };
  } finally {
    bitmap.close();
  }
}

/** The name an efficient photo keeps: the same stem, the extension the bytes actually are. */
export function efficientName(name: string): string {
  return name.replace(/\.(jpe?g|heic|heif)$/i, "") + ".jpg";
}

/** What a badge says. Short, mono, and it never claims a saving that did not happen. */
export function qualityLabel(result: EncodeResult | undefined, quality: "efficient" | "original"): string {
  if (quality === "original") return "ORIGINAL";
  if (!result) return "EFFICIENT";
  switch (result.reason) {
    case "ok":
      return "EFFICIENT";
    case "ineligible":
      return "PNG · ORIGINAL";
    case "undecodable":
      return "ORIGINAL · NO CONVERT";
    case "small":
      return "ORIGINAL · ALREADY SMALL";
    case "no-win":
      return "ORIGINAL · NO SAVING";
  }
}
