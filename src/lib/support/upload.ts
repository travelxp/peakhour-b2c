import { supportApi } from "@/lib/api/support";
import { ApiError } from "@/lib/api";

/**
 * One file to a ticket: ask the api for a place (POST /attachments), send the bytes straight there, then tell the api it is done
 * (POST /attachments/:id/complete). The api only sees small JSON. Returns the attachment id to send with the ticket or reply.
 */
export interface UploadHandle {
  promise: Promise<string>;
  abort: () => void;
}

/** A refusal or failure the person can read. */
export function uploadErrorWords(e: unknown, name: string): string {
  if (e instanceof ApiError) {
    if (e.code === "FILE_TOO_LARGE" || e.status === 413) return `${name} is too big. Pictures can be up to 10 MB and videos up to 100 MB.`;
    if (e.code === "FILE_TYPE" || e.status === 415) return `${name} isn't a type we can take. Use PNG, JPEG or WebP, or MP4 or WebM.`;
    if (e.status === 403 || e.status === 401) return `You can't attach files right now. Sign in again and try again.`;
  }
  return `${name} didn't upload. Check your connection and try again.`;
}

export function uploadAttachment(file: File, opts: { durationSec?: number; onProgress?: (fraction: number) => void } = {}): UploadHandle {
  let xhr: XMLHttpRequest | null = null;
  let aborted = false;
  const promise = (async () => {
    const slot = await supportApi.startUpload({ name: file.name.slice(0, 200), contentType: file.type, size: file.size, ...(opts.durationSec !== undefined ? { durationSec: Math.round(opts.durationSec) } : {}) });
    if (aborted) throw new Error("aborted");
    await new Promise<void>((resolve, reject) => {
      const x = new XMLHttpRequest();
      xhr = x;
      x.open("PUT", slot.uploadUrl);
      for (const [k, v] of Object.entries(slot.headers ?? {})) x.setRequestHeader(k, v);
      x.upload.onprogress = (ev) => {
        if (ev.lengthComputable) opts.onProgress?.(ev.loaded / ev.total);
      };
      x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`upload ${x.status}`)));
      x.onerror = () => reject(new Error("upload failed"));
      x.onabort = () => reject(new Error("aborted"));
      x.send(file);
    });
    if (aborted) throw new Error("aborted");
    opts.onProgress?.(1);
    const done = await supportApi.completeUpload(slot.attachmentId);
    return done.attachmentId;
  })();
  return {
    promise,
    abort: () => {
      aborted = true;
      xhr?.abort();
    },
  };
}

/** A video's length in seconds as the browser reads it, or undefined when it cannot (the api checks again). */
export function readVideoDuration(file: File): Promise<number | undefined> {
  if (typeof document === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    const finish = (d: number | undefined) => {
      URL.revokeObjectURL(url);
      v.removeAttribute("src");
      resolve(d);
    };
    const timer = setTimeout(() => finish(undefined), 4000);
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      clearTimeout(timer);
      finish(Number.isFinite(v.duration) ? v.duration : undefined);
    };
    v.onerror = () => {
      clearTimeout(timer);
      finish(undefined);
    };
    v.src = url;
  });
}
