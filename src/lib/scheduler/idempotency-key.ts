import type { CommitPlanRequest } from "./types";

/**
 * One `Idempotency-Key` per post, kept across retries of the same post.
 *
 * A commit whose reply is lost looks like a failure, and pressing again would make a second public post. Sending the same key with the
 * same body lets the api return the first commit instead. The key is kept while the post is the same and is new once the content, the
 * channels or the time change, or after the commit is known (`clear`). An api that ignores the header changes nothing: the request is
 * the one that was always sent.
 */
export interface KeyKeeper {
  /** For a body the caller builds (the scheduler form): the same body gives the same key. */
  keyFor(body: CommitPlanRequest): string;
  /** For "now" posts: the same `fingerprint` (content + channels) gives the same key AND the same first body, so a retry does not move the time. */
  claim(fingerprint: string, make: () => CommitPlanRequest): { key: string; body: CommitPlanRequest };
  clear(): void;
}

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

export function createKeyKeeper(): KeyKeeper {
  let held: { fingerprint: string; key: string; body?: CommitPlanRequest } | null = null;
  return {
    keyFor(body) {
      const fingerprint = JSON.stringify(body);
      if (!held || held.fingerprint !== fingerprint) held = { fingerprint, key: newKey() };
      return held.key;
    },
    claim(fingerprint, make) {
      if (!held || held.fingerprint !== fingerprint || !held.body) held = { fingerprint, key: newKey(), body: make() };
      return { key: held.key, body: held.body! };
    },
    clear() {
      held = null;
    },
  };
}
