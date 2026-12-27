import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * ★★THE QUOTE RECEIPT REACHES `fetch` (P-10).
 *
 * ── ⚠️WHY THIS FILE EXISTS RATHER THAN A NOTE ─────────────────────────────
 *
 * `audiences.test.ts` mocks `api.post`, so it pins what the CLIENT passes and
 * **cannot see what `request` does with it**. The mutation run said so out
 * loud: deleting the header spread from `post` left every one of those tests
 * green. That is the shape this programme calls *a guard credited to a checker
 * that does not look* — and the answer is a checker that looks, not a comment
 * saying it does not.
 *
 * ★WHAT IT PINS is narrow and load-bearing: the header survives the merge in
 * `request`, and the CSRF token survives it too. Sending `x-peaks-quote` and
 * losing `X-CSRF-Token` would trade a pricing bug for a 403 on every write.
 *
 * ── ⚠️★AND THE FIRST CUT OF THIS FILE PASSED FOR THE WRONG REASON ─────────
 *
 * Its CSRF double answered `{ data: { token } }` on any URL containing "csrf".
 * The real reader wants `{ ok: true, data: { csrf_token } }` from
 * `/v1/auth/csrf/token`, so it got **null** — and the "a caller cannot override
 * the CSRF token" case then failed against a forged value that had simply never
 * been overwritten. A double shaped to what the code ASKS FOR rather than to
 * what the test wants back is the difference between proving the ordering and
 * proving nothing.
 */

const h = vi.hoisted(() => ({
  /**
   * ⚠️★`headers` IS A SNAPSHOT, NOT `init.headers` (review round 3).
   * `request` builds ONE headers object and passes the same reference to
   * both the first attempt and the CSRF retry, mutating it in between —
   * so every captured `init` aliases one object and per-attempt
   * assertions could not distinguish attempt 0 from attempt 1. Copying
   * at capture is what makes `headersOf(0)` mean what it says.
   */
  calls: [] as Array<{
    url: string;
    init: RequestInit;
    headers: Record<string, string>;
  }>,
  /**
   * Queued answers from the CSRF endpoint; `null` means it replied WITHOUT
   * a token, which is what `getCsrfToken` turns into `null`. Empty queue
   * falls back to a healthy token, so every existing case is unchanged.
   */
  csrf: [] as Array<string | null>,
  /** How many write attempts answer CSRF_INVALID before one succeeds. */
  rejectCsrfTimes: 0,
}));

vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
  // The client fetches this on its own before any write; answer it in the shape
  // `getCsrfToken` actually reads, and record nothing so `calls` holds only the
  // request under test.
  if (String(url).includes("/v1/auth/csrf/token")) {
    const next = h.csrf.length > 0 ? h.csrf.shift()! : "csrf-abc";
    return new Response(
      JSON.stringify(
        next === null ? { ok: true, data: {} } : { ok: true, data: { csrf_token: next } },
      ),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }
  h.calls.push({
    url: String(url),
    init,
    headers: { ...((init.headers ?? {}) as Record<string, string>) },
  });
  if (h.rejectCsrfTimes > 0) {
    h.rejectCsrfTimes -= 1;
    return new Response(
      JSON.stringify({ ok: false, error: { code: "CSRF_INVALID", message: "bad csrf" } }),
      { status: 403, headers: { "content-type": "application/json" } },
    );
  }
  return new Response(JSON.stringify({ ok: true, data: { fine: true } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
});

// ⚠️SET BEFORE THE MODULE LOADS. `API_URL` is read at import time from
// `process.env`, so stubbing it after the import leaves the client with an
// empty base URL and every call throwing CONFIG_ERROR — which is exactly what
// the first run of this file did.
process.env.NEXT_PUBLIC_API_URL = "https://api.test";

const { api, clearCsrfToken, whileKeepalive } = await import("./api");

function headersOf(index = 0): Record<string, string> {
  const raw = h.calls[index]!.headers;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) out[k.toLowerCase()] = v;
  return out;
}

beforeEach(() => {
  h.calls = [];
  h.csrf = [];
  h.rejectCsrfTimes = 0;
  // ⚠️THE TOKEN IS CACHED IN MODULE SCOPE, so without this a case that
  // needs the CSRF fetch to FAIL would silently be handed the token an
  // earlier case warmed — and would pass while proving nothing.
  clearCsrfToken();
});

describe("★★api.post — a caller header reaches the request", () => {
  it("★★sends `x-peaks-quote` when the caller supplies one", async () => {
    await api.post("/v1/audiences/plan", { objective: "lead_generation" }, {
      "x-peaks-quote": "signed.receipt",
    });
    expect(h.calls).toHaveLength(1);
    expect(headersOf()["x-peaks-quote"]).toBe("signed.receipt");
    // ★AND THE CSRF TOKEN IS STILL THERE. Asserted in the same case rather than
    // the next one: a separate test relied on state `beforeEach` had already
    // cleared, which is its own way of proving nothing.
    expect(headersOf()["x-csrf-token"]).toBe("csrf-abc");
  });

  it("sends no such header when the caller supplies none", async () => {
    await api.post("/v1/audiences/plan", { objective: "lead_generation" });
    expect(headersOf()).not.toHaveProperty("x-peaks-quote");
    // The ordinary headers are untouched.
    expect(headersOf()["content-type"]).toBe("application/json");
    expect(headersOf()["x-csrf-token"]).toBe("csrf-abc");
  });

  it("★★a caller cannot override the CSRF token", async () => {
    // ⚠️`request` applies caller headers and THEN sets CSRF, so CSRF wins.
    // Worth pinning because the ordering is the only thing that makes the
    // header parameter safe to have added at all.
    await api.post("/v1/x", { a: 1 }, { "X-CSRF-Token": "forged" });
    expect(headersOf()["x-csrf-token"]).toBe("csrf-abc");
  });

  it.each([["x-csrf-token"], ["X-Csrf-Token"], ["X-CSRF-TOKEN"]])(
    "★★…in ANY casing, including %s (round 1)",
    async (key) => {
      // ⚠️THE MERGE IS CASE-SENSITIVE AND `headers` IS A PLAIN OBJECT, so a
      // caller using a different spelling left a SECOND key — and `fetch`
      // joins duplicate header names with a comma, producing
      // `x-csrf-token: forged, real`. The built-in CSRF retry rewrites only
      // the canonical spelling, so it could not clear it either.
      //
      // ★LATENT (no caller does this today) AND IT IS THE GUARANTEE THAT
      // JUSTIFIED THE PARAMETER, so it is made true rather than documented as
      // holding for one spelling. The first version of this file tested that
      // one spelling and would have passed throughout.
      await api.post("/v1/x", { a: 1 }, { [key]: "forged" });
      const sent = headersOf();
      expect(sent["x-csrf-token"]).toBe("csrf-abc");
      // ★AND EXACTLY ONE KEY SURVIVES. Asserting the value alone passes on a
      // comma-joined pair whose first half happens to be right.
      const csrfKeys = Object.keys(h.calls[0]!.init.headers as Record<string, string>).filter(
        (k) => k.toLowerCase() === "x-csrf-token",
      );
      expect(csrfKeys).toHaveLength(1);
    },
  );
});

describe("★★the caller CSRF header is stripped even when we hold none (round 2)", () => {
  it("★★strips a forged header on the path where the CSRF fetch FAILED", async () => {
    // ⚠️ROUND 1 PUT THE STRIP INSIDE `if (token)`. `getCsrfToken` is
    // best-effort and answers null on any failure — so on exactly that
    // path a caller header survived into the request. It is the ONE path
    // where nothing of ours would have overwritten it, and it is the path
    // the guard skipped.
    h.csrf = [null];
    await api.post("/v1/x", { a: 1 }, { "x-csrf-token": "forged" });
    expect(headersOf()["x-csrf-token"]).toBeUndefined();
  });

  it("★★and the CSRF_INVALID retry still leaves exactly one key", async () => {
    // The retry assigns the canonical spelling to the SAME headers object.
    // This is the end-to-end statement of the invariant — the strip before
    // the first attempt is what makes the retry safe, and there is
    // deliberately no second strip down there to be inert.
    h.csrf = [null, "csrf-real"];
    h.rejectCsrfTimes = 1;
    await api.post("/v1/x", { a: 1 }, { "x-csrf-token": "forged" });
    expect(h.calls).toHaveLength(2);
    // ⚠️★PER ATTEMPT, WHICH IS ONLY MEANINGFUL BECAUSE THE DOUBLE NOW
    // SNAPSHOTS (round 3). `request` passes ONE headers object to both
    // fetches and mutates it in between, so before the snapshot these two
    // assertions read the same object and the first could not fail.
    //
    // ★THE FIRST ATTEMPT CARRIED NO TOKEN AT ALL — the CSRF fetch answered
    // null — and the forged one was stripped anyway, which is R2.6. The
    // retry is where a token first appears, and there is exactly one.
    expect(headersOf(0)["x-csrf-token"]).toBeUndefined();
    const retry = h.calls[1]!.headers;
    const csrfKeys = Object.keys(retry).filter((k) => k.toLowerCase() === "x-csrf-token");
    expect(csrfKeys).toHaveLength(1);
    expect(headersOf(1)["x-csrf-token"]).toBe("csrf-real");
  });
});

describe("whileKeepalive: a reply posted as the tab closes", () => {
  it("asks the browser to finish the send (keepalive) only inside it", async () => {
    await whileKeepalive(() => api.post("/v1/x", { a: 1 }));
    await api.post("/v1/x", { a: 2 });
    expect(h.calls[0]!.init.keepalive).toBe(true);
    expect(h.calls[1]!.init.keepalive).toBeUndefined();
  });
});
