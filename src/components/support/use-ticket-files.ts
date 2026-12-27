"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { checkFile, MAX_FILES } from "@/lib/support/raise";
import { readVideoDuration, uploadAttachment, uploadErrorWords, type UploadHandle } from "@/lib/support/upload";

export interface TicketFile {
  key: string;
  name: string;
  size: number;
  contentType: string;
  status: "uploading" | "ready" | "failed";
  /** 0 to 1. */
  progress: number;
  attachmentId?: string;
  error?: string;
}

/**
 * The files on a ticket or a reply: add (choose, drag, paste), upload each as soon as it is added, show progress, remove, try again.
 * `busy` is true while any file is still going up, so Send can wait. `notices` are files refused before they started.
 */
export function useTicketFiles() {
  const [files, setFiles] = useState<TicketFile[]>([]);
  const [notices, setNotices] = useState<string[]>([]);
  const handles = useRef(new Map<string, UploadHandle>());
  const sources = useRef(new Map<string, { file: File; durationSec?: number }>());
  const filesRef = useRef<TicketFile[]>([]);
  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  const counter = useRef(0);
  /** Bumped by clear(): an add still waiting on a video duration when it changes belongs to a ticket already sent or closed, and stops. */
  const generation = useRef(0);

  const patch = useCallback((key: string, p: Partial<TicketFile>) => setFiles((cur) => cur.map((f) => (f.key === key ? { ...f, ...p } : f))), []);

  const start = useCallback(
    (key: string) => {
      const src = sources.current.get(key);
      if (!src) return;
      patch(key, { status: "uploading", progress: 0, error: undefined });
      const h = uploadAttachment(src.file, { durationSec: src.durationSec, onProgress: (p) => patch(key, { progress: p }) });
      handles.current.set(key, h);
      h.promise.then(
        (attachmentId) => {
          handles.current.delete(key);
          patch(key, { status: "ready", progress: 1, attachmentId });
        },
        (e: unknown) => {
          handles.current.delete(key);
          if (e instanceof Error && e.message === "aborted") return;
          patch(key, { status: "failed", error: uploadErrorWords(e, src.file.name) });
        },
      );
    },
    [patch],
  );

  const add = useCallback(
    async (incoming: File[]) => {
      const refused: string[] = [];
      const mine = generation.current;
      let have = filesRef.current.length;
      for (const file of incoming) {
        const isVideo = file.type.startsWith("video/");
        const durationSec = isVideo ? await readVideoDuration(file) : undefined;
        if (generation.current !== mine) return;
        const verdict = checkFile(file, have, durationSec);
        if (!verdict.ok) {
          refused.push(verdict.reason ?? `${file.name} can't be attached.`);
          continue;
        }
        const key = `f${++counter.current}`;
        sources.current.set(key, { file, durationSec });
        const entry: TicketFile = { key, name: file.name, size: file.size, contentType: file.type, status: "uploading", progress: 0 };
        filesRef.current = [...filesRef.current, entry];
        setFiles(filesRef.current);
        have += 1;
        start(key);
      }
      setNotices(refused);
    },
    [start],
  );

  const remove = useCallback((key: string) => {
    handles.current.get(key)?.abort();
    handles.current.delete(key);
    sources.current.delete(key);
    setFiles((cur) => cur.filter((f) => f.key !== key));
    setNotices([]);
  }, []);

  const clear = useCallback(() => {
    generation.current += 1;
    handles.current.forEach((h) => h.abort());
    handles.current.clear();
    sources.current.clear();
    filesRef.current = [];
    setFiles([]);
    setNotices([]);
  }, []);

  useEffect(
    () => () => {
      handles.current.forEach((h) => h.abort());
    },
    [],
  );

  return {
    files,
    notices,
    add,
    remove,
    retry: start,
    clear,
    busy: files.some((f) => f.status === "uploading"),
    failed: files.filter((f) => f.status === "failed").length,
    readyIds: files.flatMap((f) => (f.status === "ready" && f.attachmentId ? [f.attachmentId] : [])),
    full: files.length >= MAX_FILES,
  };
}

/** The image files on the clipboard (a pasted screenshot), named so a list of them reads well. */
export function imagesFromClipboard(data: DataTransfer | null | undefined): File[] {
  const out: File[] = [];
  for (const item of Array.from(data?.items ?? [])) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const f = item.getAsFile();
      if (f) out.push(f.name && f.name !== "image.png" ? f : new File([f], `Pasted screenshot ${out.length + 1}.${f.type === "image/jpeg" ? "jpg" : f.type === "image/webp" ? "webp" : "png"}`, { type: f.type }));
    }
  }
  return out;
}
