import { describe, expect, it } from "vitest";
import { createKeyKeeper } from "./idempotency-key";
import type { CommitPlanRequest } from "./types";

const body = (text: string, at = "2026-12-20T09:00:00Z"): CommitPlanRequest => ({
  source: { sourceType: "ad_hoc", sourceTextHash: "h" },
  channels: [{ channel: "x", payload: { text } }],
  staggerStrategy: "synchronized",
  canonicalScheduledAtUtc: at,
  timezone: "UTC",
});

describe("createKeyKeeper", () => {
  it("keeps one key for the same body across retries", () => {
    const k = createKeyKeeper();
    expect(k.keyFor(body("a"))).toBe(k.keyFor(body("a")));
  });
  it("a new key once the content, the channels or the time change", () => {
    const k = createKeyKeeper();
    const first = k.keyFor(body("a"));
    expect(k.keyFor(body("b"))).not.toBe(first);
    const second = k.keyFor(body("b"));
    expect(k.keyFor(body("b", "2026-12-21T09:00:00Z"))).not.toBe(second);
    const third = k.keyFor({ ...body("b", "2026-12-21T09:00:00Z"), channels: [{ channel: "linkedin", payload: { text: "b" } }] });
    expect(third).not.toBe(second);
  });
  it("a new key after the commit is known", () => {
    const k = createKeyKeeper();
    const first = k.keyFor(body("a"));
    k.clear();
    expect(k.keyFor(body("a"))).not.toBe(first);
  });
  it("claim keeps the first body (and so its time) for the same post, and makes a new one when the post changes", () => {
    const k = createKeyKeeper();
    let n = 0;
    const make = () => body("a", `2026-12-20T09:0${n++}:00Z`);
    const one = k.claim("post-1", make);
    const again = k.claim("post-1", make);
    expect(again.key).toBe(one.key);
    expect(again.body.canonicalScheduledAtUtc).toBe(one.body.canonicalScheduledAtUtc);
    const other = k.claim("post-2", make);
    expect(other.key).not.toBe(one.key);
    expect(other.body.canonicalScheduledAtUtc).not.toBe(one.body.canonicalScheduledAtUtc);
  });
});
