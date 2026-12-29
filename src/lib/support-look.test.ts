// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installSupportLook, isLookPage, lookState, resetSupportLook } from "./support-look";
import { cmsAddress, lookFetch, lookIsOver } from "./support-look-run";

const API = "https://api.example.test";
vi.stubEnv("NEXT_PUBLIC_API_URL", API);
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const real = vi.fn<typeof fetch>();
const sent = () => {
  const [url, init] = real.mock.calls[0]!;
  return { url: String(url), init: init!, headers: new Headers(init!.headers) };
};
const info = { orgId: "o", businessName: "Kora Living", ticketNumber: "PH-1182", allowedByName: "Priya", linkedinLeftOut: true, endsAt: Date.now() + 60_000, pages: [/^\/$/, /^\/growth$/] };

beforeEach(() => {
  real.mockReset().mockImplementation(async () => json(200, { ok: true, data: {} }));
  sessionStorage.clear();
  window.history.replaceState(null, "", "/dashboard/growth");
  resetSupportLook({ phase: "on", info }, "tok");
});

describe("a request of a tab that is looking", () => {
  it("★goes with the look's token and the page, and never with a cookie, whatever the caller asked for", async () => {
    await lookFetch(real, `${API}/v1/growth/home?a=1`, { credentials: "include" });
    const s = sent();
    expect(s.url).toBe(`${API}/v1/growth/home?a=1`);
    expect(s.init.credentials).toBe("omit");
    expect(s.headers.get("X-Support-Look")).toBe("tok");
    expect(s.headers.get("X-Look-Page")).toBe("/dashboard/growth");
  });
  it.each(["POST", "PUT", "PATCH", "DELETE"])("★a %s to the api or to any other site is not sent", async (method) => {
    for (const url of [`${API}/v1/content/ideas`, `${API}/v1/auth/logout`, `${API}/v1/auth/refresh`, "https://x.r2.cloudflarestorage.com/a"]) {
      const res = await lookFetch(real, url, { method });
      expect(res.status).toBe(403);
      expect((await res.json()).error.code).toBe("LOOK_ONLY");
    }
    expect((await lookFetch(real, new Request(`${API}/v1/x`, { method }))).status).toBe(403);
    expect(real).not.toHaveBeenCalled();
  });
  it("may end itself and record a page", async () => {
    await lookFetch(real, `${API}/v1/look/end`, { method: "POST" });
    await lookFetch(real, `${API}/v1/look/page`, { method: "POST" });
    expect(real).toHaveBeenCalledTimes(2);
  });
  it("asks for the look's identity in place of the person's", async () => {
    real.mockResolvedValue(json(200, { ok: true, data: { me: { business: { name: "Kora Living" } }, look: { orgId: "o", ticketNumber: "PH-1182", allowedByName: "Priya", secondsLeft: 900, pages: [{ path: "^\\/growth$" }] } } }));
    const res = await lookFetch(real, `${API}/v1/auth/me`);
    expect(sent().url).toBe(`${API}/v1/look/me`);
    expect(await res.json()).toEqual({ ok: true, data: { business: { name: "Kora Living" } } });
    const s = lookState();
    expect(s.phase === "on" && isLookPage(s.info, "/dashboard/growth/")).toBe(true);
    expect(s.phase === "on" && isLookPage(s.info, "/dashboard/leads")).toBe(false);
  });
  it("★once over, it stays over: nothing is sent, also after a reload", async () => {
    real.mockResolvedValue(json(401, { ok: false, error: { code: "LOOK_ENDED", message: "x", details: { why: "merchant" } } }));
    await lookFetch(real, `${API}/v1/growth/home`);
    expect(lookState()).toMatchObject({ phase: "over", why: "merchant", businessName: "Kora Living" });
    expect(sessionStorage.getItem("ph_support_look")).toContain('"over":"merchant"');
    expect(sessionStorage.getItem("ph_support_look")).not.toContain("tok");
    real.mockClear();
    expect((await lookFetch(real, `${API}/v1/growth/home`)).status).toBe(401);
    expect(real).not.toHaveBeenCalled();
    lookIsOver("time");
    expect(lookState()).toMatchObject({ why: "merchant" });
  });
  it("leaves the Dashboard's own files alone", async () => {
    await lookFetch(real, "/_next/data/x.json", { credentials: "same-origin" });
    expect(sent().headers.get("X-Support-Look")).toBeNull();
  });
});

describe("the way back to the CMS", () => {
  it("★is only ever our own address", () => {
    expect(cmsAddress("https://dev-cms.peakhour.ai/x")).toBe("https://dev-cms.peakhour.ai");
    for (const bad of ["http://cms.peakhour.ai", "https://peakhour.ai.evil.test", "https://evilpeakhour.ai", "javascript:alert(1)", "", null]) expect(cmsAddress(bad)).toBe("");
  });
});

describe("the tab, from its first moment", () => {
  it("★nothing leaves as the person's own, also before the rest of the look has loaded", async () => {
    const kept = window.fetch;
    const xhr = XMLHttpRequest.prototype.open;
    window.fetch = real;
    resetSupportLook();
    sessionStorage.setItem("ph_support_look", JSON.stringify({ token: "tok2" }));
    installSupportLook();
    expect(lookState()).toEqual({ phase: "on", info: null });
    const first = window.fetch(`${API}/v1/needs-you`, { credentials: "include" });
    expect(real).not.toHaveBeenCalled();
    expect(() => new XMLHttpRequest().open("PUT", "https://x.r2.cloudflarestorage.com/a")).toThrow();
    await first;
    expect(sent().init.credentials).toBe("omit");
    expect(sent().headers.get("X-Support-Look")).toBe("tok2");
    window.fetch = kept;
    XMLHttpRequest.prototype.open = xhr;
  });
  it("does nothing in any other tab", () => {
    resetSupportLook();
    const kept = window.fetch;
    installSupportLook();
    expect(window.fetch).toBe(kept);
    expect(lookState()).toEqual({ phase: "off" });
  });
});
