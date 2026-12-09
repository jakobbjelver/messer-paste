import { describe, expect, it } from "vitest";

import { parsePhotoView, parseWrap } from "./prefs";

describe("parseWrap", () => {
  it("prefers what was stored", () => {
    expect(parseWrap("1", false)).toBe(true);
    expect(parseWrap("0", true)).toBe(false);
  });

  it("falls back to the viewport on a first visit", () => {
    expect(parseWrap(null, true)).toBe(true);
    expect(parseWrap(null, false)).toBe(false);
    expect(parseWrap("junk", false)).toBe(false);
  });
});

describe("parsePhotoView", () => {
  it("takes what was stored, or the surface's own default", () => {
    expect(parsePhotoView(null)).toBe("compact");
    expect(parsePhotoView("junk")).toBe("compact");
    expect(parsePhotoView(null, "preview")).toBe("preview");
    expect(parsePhotoView("preview")).toBe("preview");
    expect(parsePhotoView("compact", "preview")).toBe("compact");
  });
});
