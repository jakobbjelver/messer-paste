import { describe, expect, it } from "vitest";

import { efficientName, encodePhoto, qualityLabel, scaleFor } from "./image-encode";

describe("scaleFor", () => {
  it("caps the long edge and keeps the shape", () => {
    expect(scaleFor(4284, 5712, 2048)).toEqual({ width: 1536, height: 2048, scale: 2048 / 5712 });
    expect(scaleFor(5712, 4284, 2048)).toEqual({ width: 2048, height: 1536, scale: 2048 / 5712 });
  });

  it("never enlarges a small photo", () => {
    expect(scaleFor(800, 600, 2048)).toMatchObject({ width: 800, height: 600, scale: 1 });
  });
});

describe("encodePhoto", () => {
  it("leaves a PNG alone: a screenshot's alpha has to survive", async () => {
    const file = new File(["x"], "shot.png", { type: "image/png" });
    await expect(encodePhoto(file)).resolves.toEqual({ blob: null, reason: "ineligible" });
  });

  it("leaves a video alone", async () => {
    const file = new File(["x"], "clip.mov", { type: "video/quicktime" });
    await expect(encodePhoto(file)).resolves.toEqual({ blob: null, reason: "ineligible" });
  });

  it("falls back to the original when the engine cannot decode it", async () => {
    // No createImageBitmap in this environment is exactly the "cannot decode" branch a phone hits
    // with a HEIC in a non-Safari engine.
    const file = new File(["x"], "IMG_1.heic", { type: "image/heic" });
    await expect(encodePhoto(file)).resolves.toMatchObject({ blob: null, reason: "undecodable" });
  });
});

describe("efficientName", () => {
  it("keeps the stem and names the bytes that were sent", () => {
    expect(efficientName("IMG_4021.HEIC")).toBe("IMG_4021.jpg");
    expect(efficientName("IMG_4021.jpeg")).toBe("IMG_4021.jpg");
    expect(efficientName("IMG_4021.jpg")).toBe("IMG_4021.jpg");
  });
});

describe("qualityLabel", () => {
  it("never claims a saving that did not happen", () => {
    expect(qualityLabel({ blob: new Blob(), reason: "ok" }, "efficient")).toBe("Efficient · 2048 px, EXIF removed");
    expect(qualityLabel({ blob: null, reason: "undecodable" }, "efficient")).toBe(
      "Original · this photo could not be converted",
    );
    expect(qualityLabel({ blob: null, reason: "no-win" }, "efficient")).toBe(
      "Original · converting would not save anything",
    );
    expect(qualityLabel({ blob: null, reason: "ok" }, "original")).toBe("Original");
  });
});
