import { useCallback, useMemo, useReducer, useRef } from "react";

import type { LanguageId } from "@/lib/language";
import type { PasteDetail } from "@/api";
import { measurePhoto } from "@/lib/photo";
import { encodePhoto, type EncodeResult } from "@/lib/image-encode";
import type { StageState } from "@/lib/stage-all";

export type PhotoQuality = "efficient" | "original";

export type DraftFile = {
  key: string;
  id?: string;
  name: string;
  mime: string;
  size: number;
  file?: File;
  url?: string;
  /** Measured locally (or read from the server) so the preview reserves the right box. */
  width?: number;
  height?: number;
  thumbs?: number[];
  /** How this photo will be sent. Absent for anything that is not a photo. */
  quality?: PhotoQuality;
  /** The re-encoded copy, when "efficient" produced one. Never persisted: it is re-derived. */
  upload?: Blob;
  /** What the encoder managed, so the badge never claims a saving that did not happen. */
  encode?: EncodeResult;
  /** Where this file stands in the current save. */
  stage?: StageState;
  progress?: number;
  uploadId?: string;
  /** The server's note on how the bytes arrived, for a file that already exists. */
  origin?: string;
};

export type DraftState = {
  title: string;
  text: string;
  language: LanguageId;
  expiresIn: number;
  burn: boolean;
  visibility: "private" | "public";
  /** Empty means "keep the stored password" when editing, and "no password" when creating. */
  password: string;
  clearPassword: boolean;
  maxViews: number;
  files: DraftFile[];
  /** What a newly attached photo will be sent as. */
  photoQuality: PhotoQuality;
};

export const EMPTY: DraftState = {
  title: "",
  text: "",
  language: "auto",
  expiresIn: 86_400,
  burn: false,
  visibility: "private",
  password: "",
  clearPassword: false,
  maxViews: 0,
  files: [],
  photoQuality: "efficient",
};

type Action =
  | { type: "patch"; patch: Partial<DraftState> }
  | { type: "add"; files: DraftFile[] }
  | { type: "file-patch"; key: string; patch: Partial<DraftFile> }
  | { type: "remove"; key: string }
  | { type: "reset" }
  | { type: "hydrate"; state: DraftState }
  | { type: "load"; paste: PasteDetail };

let seq = 0;

function revoke(files: DraftFile[]) {
  for (const file of files) if (file.url) URL.revokeObjectURL(file.url);
}

function reducer(state: DraftState, action: Action): DraftState {
  switch (action.type) {
    case "patch":
      return { ...state, ...action.patch };
    case "add":
      return { ...state, files: [...state.files, ...action.files] };
    case "file-patch":
      return {
        ...state,
        files: state.files.map((file) => (file.key === action.key ? { ...file, ...action.patch } : file)),
      };
    case "remove": {
      const target = state.files.find((file) => file.key === action.key);
      if (target?.url) URL.revokeObjectURL(target.url);
      return { ...state, files: state.files.filter((file) => file.key !== action.key) };
    }
    case "reset": {
      revoke(state.files);
      return { ...EMPTY };
    }
    // A restored draft replaces the state wholesale; the previews it brings are its own.
    case "hydrate": {
      revoke(state.files);
      return action.state;
    }
    case "load":
      return {
        title: action.paste.title,
        text: action.paste.text ?? "",
        language: action.paste.language as LanguageId,
        expiresIn: action.paste.expiresAt
          ? Math.max(0, action.paste.expiresAt - Math.round(Date.now() / 1000))
          : 0,
        burn: action.paste.burn,
        visibility: action.paste.visibility ?? "private",
        password: "",
        clearPassword: false,
        maxViews: action.paste.maxViews ?? 0,
        photoQuality: state.photoQuality,
        files: (action.paste.files ?? []).map((file) => ({
          key: `srv-${file.id}`,
          id: file.id,
          name: file.name,
          mime: file.mime,
          size: file.size,
          width: file.width,
          height: file.height,
          thumbs: file.thumbs,
          origin: file.origin,
        })),
      };
    default:
      return state;
  }
}

export function useDraft() {
  const [draft, dispatch] = useReducer(reducer, EMPTY);
  // The callback below outlives a render, so it reads the current quality from here rather than
  // closing over a stale draft.
  const latest = useRef(draft);
  latest.current = draft;

  const set = useCallback((patch: Partial<DraftState>) => dispatch({ type: "patch", patch }), []);
  const patchFile = useCallback(
    (key: string, patch: Partial<DraftFile>) => dispatch({ type: "file-patch", key, patch }),
    [],
  );

  // Measured and stamped before the dispatch, not after: a preview that appears at one shape and
  // snaps to another is the shift this page spent its budget removing. Photos are encoded in the
  // background one at a time — ten 4K decodes at once is how a phone tab runs out of memory.
  const addFiles = useCallback(async (files: File[]) => {
    const sizes = await Promise.all(files.map((file) => measurePhoto(file)));
    const quality = latest.current.photoQuality;
    const added = files.map<DraftFile>((file, index) => {
      const size = sizes[index];
      const isImage = file.type.startsWith("image/");
      return {
        key: `new-${++seq}`,
        name: file.name || "pasted-file",
        mime: file.type || "application/octet-stream",
        size: file.size,
        file,
        url: isImage ? URL.createObjectURL(file) : undefined,
        width: size?.width,
        height: size?.height,
        quality: isImage ? quality : undefined,
        stage: "queued",
      };
    });
    dispatch({ type: "add", files: added });

    void (async () => {
      for (const file of added) {
        if (file.quality !== "efficient" || !file.file) continue;
        const result = await encodePhoto(file.file);
        dispatch({
          type: "file-patch",
          key: file.key,
          patch: { encode: result, upload: result.blob ?? undefined },
        });
      }
    })();
  }, []);

  const removeFile = useCallback((key: string) => dispatch({ type: "remove", key }), []);
  const reset = useCallback(() => dispatch({ type: "reset" }), []);
  const load = useCallback((paste: PasteDetail) => dispatch({ type: "load", paste }), []);
  const hydrate = useCallback((state: DraftState) => dispatch({ type: "hydrate", state }), []);

  const counts = useMemo(() => {
    const lines = draft.text === "" ? 0 : draft.text.split("\n").length;
    const textBytes = new TextEncoder().encode(draft.text).length;
    // The bytes that will actually travel, not the ones on disk: that is the number the person is
    // waiting for, and an efficient photo is a fraction of its original.
    const fileBytes = draft.files.reduce((total, file) => total + (file.upload?.size ?? file.size), 0);
    const photos = draft.files.filter((file) => file.mime.startsWith("image/")).length;
    return { lines, textBytes, fileBytes, photos, files: draft.files.length - photos };
  }, [draft.text, draft.files]);

  return { draft, set, patchFile, addFiles, removeFile, reset, load, hydrate, counts };
}
