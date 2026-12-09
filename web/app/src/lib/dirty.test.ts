import { describe, expect, it } from "vitest";

import type { PasteDetail } from "@/api";
import { EMPTY, type DraftState } from "@/hooks/use-draft";

import { isDirty, shapeOfPaste } from "./dirty";

const NOW = 1_800_000_000;

const paste: PasteDetail = {
  slug: "ABCD2345",
  title: "a paste",
  language: "go",
  kind: "mixed",
  textBytes: 5,
  fileBytes: 100,
  fileCount: 1,
  views: 0,
  burn: false,
  visibility: "private",
  maxViews: null,
  locked: false,
  expiresAt: NOW + 3600,
  createdAt: NOW - 60,
  updatedAt: NOW - 10,
  text: "hello",
  files: [
    { id: "FILE1234", name: "a.png", mime: "image/png", size: 100, origin: "efficient" },
  ],
};

const asDraft = (patch: Partial<DraftState> = {}): DraftState => ({
  ...EMPTY,
  title: paste.title,
  text: paste.text,
  language: "go",
  expiresIn: 3600,
  files: [
    {
      key: "srv-FILE1234",
      id: "FILE1234",
      name: "a.png",
      mime: "image/png",
      size: 100,
      origin: "efficient",
    },
  ],
  ...patch,
});

describe("isDirty", () => {
  const baseline = shapeOfPaste(paste, NOW);

  it("is clean for the row as it was loaded", () => {
    expect(isDirty(asDraft(), baseline)).toBe(false);
  });

  it("does not call an untouched edit dirty one second later", () => {
    expect(isDirty(asDraft({ expiresIn: 3599 }), baseline)).toBe(false);
  });

  it("sees every editable field", () => {
    expect(isDirty(asDraft({ title: "renamed" }), baseline)).toBe(true);
    expect(isDirty(asDraft({ text: "hello!" }), baseline)).toBe(true);
    expect(isDirty(asDraft({ language: "json" }), baseline)).toBe(true);
    expect(isDirty(asDraft({ expiresIn: 86_400 }), baseline)).toBe(true);
    expect(isDirty(asDraft({ burn: true }), baseline)).toBe(true);
    expect(isDirty(asDraft({ maxViews: 3 }), baseline)).toBe(true);
  });

  it("sees a file added, removed or switched", () => {
    expect(isDirty(asDraft({ files: [] }), baseline)).toBe(true);
    expect(
      isDirty(
        asDraft({
          files: [
            ...asDraft().files,
            { key: "new-1", name: "b.jpg", mime: "image/jpeg", size: 5, quality: "efficient" },
          ],
        }),
        baseline,
      ),
    ).toBe(true);
    expect(isDirty(asDraft({ files: [{ ...asDraft().files[0], quality: "original" }] }), baseline)).toBe(true);
  });

  it("a new paste is dirty once it holds anything", () => {
    expect(isDirty(EMPTY, null)).toBe(false);
    expect(isDirty({ ...EMPTY, text: "x" }, null)).toBe(true);
    expect(isDirty({ ...EMPTY, title: "x" }, null)).toBe(true);
    expect(isDirty({ ...EMPTY, files: [{ key: "new-1", name: "a", mime: "text/plain", size: 1 }] }, null)).toBe(true);
  });
});
