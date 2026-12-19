/**
 * The last few requests that failed, kept in memory only (never stored, never sent on their own). "Report this" and the Help dialog read
 * the newest one so a ticket carries the message, the request number and the path. The body of a request is never kept.
 */
export interface FailedRequest {
  message: string;
  requestId?: string;
  path: string;
  status: number;
  /** ISO time. */
  at: string;
}

const RING_SIZE = 5;
const ring: FailedRequest[] = [];

/** Support's own calls and sign-in plumbing are not what a person is reporting. */
function ignored(path: string, status: number): boolean {
  return status === 401 || path.startsWith("/v1/feedback") || path.startsWith("/v1/cms/support") || path.includes("/auth/");
}

export function recordFailedRequest(input: { path: string; status: number; message: string; requestId?: string }): void {
  if (ignored(input.path, input.status)) return;
  const path = (input.path.split("?")[0] ?? "").slice(0, 300);
  ring.push({ message: input.message.slice(0, 500), requestId: input.requestId?.slice(0, 100), path, status: input.status, at: new Date().toISOString() });
  if (ring.length > RING_SIZE) ring.shift();
}

/** The newest failure no older than `withinMs`, or null. */
export function lastFailedRequest(withinMs = 30 * 60_000, now = Date.now()): FailedRequest | null {
  const last = ring[ring.length - 1];
  if (!last) return null;
  return now - Date.parse(last.at) <= withinMs ? last : null;
}

export function clearFailedRequests(): void {
  ring.length = 0;
}
