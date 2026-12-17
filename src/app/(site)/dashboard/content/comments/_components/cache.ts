import type { QueryClient } from "@tanstack/react-query";
import type { CommentChannel, CommentRow } from "@/lib/content-comments";
import type { MetaFeed } from "@/lib/content-comments-meta";

/** X keeps its rows with the cursors of its two lists (unread, all); null when a list has no more. */
export interface XFeed { rows: CommentRow[]; xCursors: { unread: string | null; all: string | null } }
export type Data = CommentRow[] | MetaFeed | XFeed;
export const rowsOf = (d: Data | undefined): CommentRow[] | undefined => (d === undefined ? undefined : Array.isArray(d) ? d : d.rows);

/** Change one channel's rows in the cache, whichever shape that channel keeps them in. */
export function patchRows(qc: QueryClient, channel: CommentChannel, fn: (rows: CommentRow[]) => CommentRow[]) {
  qc.setQueryData<Data>(["content-comments", channel], (d) => (d === undefined ? d : Array.isArray(d) ? fn(d) : { ...d, rows: fn(d.rows) }));
}

/** Change a Facebook or Instagram feed's own bookkeeping (what is in flight, what was deleted). Other channels keep none. */
export function patchFeed(qc: QueryClient, channel: CommentChannel, fn: (feed: MetaFeed) => MetaFeed) {
  qc.setQueryData<Data>(["content-comments", channel], (d) => (d === undefined || Array.isArray(d) || "xCursors" in d ? d : fn(d)));
}
