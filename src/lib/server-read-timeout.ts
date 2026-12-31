/**
 * The longest a server-rendered page waits for one public API read (2026-12-31,
 * performance audit: these reads had no limit, so a slow API stalled the HTML of
 * every public page). 5 s leaves room for an API cold start. A read that runs out
 * takes the same path as a failed one: the caller's existing fallback.
 *
 * ★Next drops a caller's `signal` when it refreshes a stale fetch-cache entry, and
 * inside `unstable_cache` it waits for that refresh. So the reads inside
 * `unstable_cache` are `no-store`. A CMS read is on the fetch cache alone, where a
 * stale entry is served at once and refreshed behind the visitor.
 */
export const SERVER_READ_TIMEOUT_MS = 5_000;

/**
 * The limit for a CMS page and the CMS sitemap. These have no fallback: a failed
 * read answers 5xx, so a slow page is better than an error page.
 */
export const CMS_READ_TIMEOUT_MS = 15_000;
