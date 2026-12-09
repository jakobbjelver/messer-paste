import {
  FileArchive,
  FileAudio,
  FileCode,
  FileCsv,
  FileDoc,
  FileImage,
  FilePdf,
  FileText,
  FileVideo,
  FileXls,
  FileZip,
  type Icon,
} from "@phosphor-icons/react";

/**
 * One file, one glyph, one tint. A tile is small, so the icon is most of what a person reads: the
 * type first, the name second. The colours are a category cue on the icon only — never a status, and
 * never the tile's background — and they live as tokens in `app.css` (declared in MESSER.md §17).
 */
export type FileLook = { Icon: Icon; className: string };

const LOOKS: Record<string, FileLook> = {
  pdf: { Icon: FilePdf, className: "text-[var(--file-pdf)]" },
  doc: { Icon: FileDoc, className: "text-[var(--file-doc)]" },
  sheet: { Icon: FileXls, className: "text-[var(--file-image)]" },
  csv: { Icon: FileCsv, className: "text-[var(--file-image)]" },
  archive: { Icon: FileZip, className: "text-[var(--file-archive)]" },
  audio: { Icon: FileAudio, className: "text-[var(--file-audio)]" },
  video: { Icon: FileVideo, className: "text-[var(--file-video)]" },
  image: { Icon: FileImage, className: "text-[var(--file-image)]" },
  code: { Icon: FileCode, className: "text-[var(--file-code)]" },
  text: { Icon: FileText, className: "text-[var(--text-2)]" },
  other: { Icon: FileArchive, className: "text-[var(--text-3)]" },
};

const BY_EXT: Record<string, string> = {
  pdf: "pdf",
  doc: "doc", docx: "doc", odt: "doc", rtf: "doc", pages: "doc",
  xls: "sheet", xlsx: "sheet", ods: "sheet", numbers: "sheet",
  csv: "csv", tsv: "csv",
  zip: "archive", rar: "archive", "7z": "archive", tar: "archive", gz: "archive", bz2: "archive", xz: "archive", dmg: "archive",
  mp3: "audio", m4a: "audio", aac: "audio", flac: "audio", wav: "audio", ogg: "audio", opus: "audio",
  mp4: "video", mov: "video", m4v: "video", mkv: "video", webm: "video", avi: "video",
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", heic: "image", heif: "image", avif: "image", svg: "image",
  json: "code", js: "code", mjs: "code", ts: "code", tsx: "code", jsx: "code", go: "code", py: "code",
  rs: "code", c: "code", h: "code", css: "code", html: "code", sh: "code", yml: "code", yaml: "code",
  toml: "code", xml: "code", md: "text", txt: "text", log: "text",
};

/** Mime first (a server row carries it), extension second (a dropped file may not). */
export function fileLook(name: string, mime = ""): FileLook {
  const type = mime.toLowerCase();
  if (type.startsWith("image/")) return LOOKS.image;
  if (type.startsWith("audio/")) return LOOKS.audio;
  if (type.startsWith("video/")) return LOOKS.video;
  if (type === "application/pdf") return LOOKS.pdf;
  if (type === "text/csv") return LOOKS.csv;
  if (type === "text/plain") return LOOKS.text;
  if (/zip|tar|rar|7z|gzip|x-compressed|x-bzip/.test(type)) return LOOKS.archive;
  if (/msword|officedocument|opendocument\.text|rtf/.test(type)) return LOOKS.doc;
  if (/spreadsheet|excel/.test(type)) return LOOKS.sheet;
  if (/^text\/(x-)?(json|javascript|typescript|css|html|xml|x-sh)/.test(type)) return LOOKS.code;

  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  return LOOKS[BY_EXT[ext] ?? "other"] ?? LOOKS.other;
}
