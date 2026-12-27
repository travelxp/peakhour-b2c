// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), biz: { _id: "b1" } as { _id: string }, authLoading: false }));
vi.mock("@/lib/api", () => ({ api: { get: h.get, post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }, ApiError: class extends Error {} }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: h.biz, org: { _id: "o1" }, isLoading: h.authLoading }) }));

const { useTeamClock, useSaveDeskSettings } = await import("./use-inbox-desk");
const { teamTimeZone, setTeamTimeZone, DEFAULT_TEAM_TIME_ZONE } = await import("@/lib/team-time-zone");

let host: HTMLDivElement;
let root: Root;
let qc: QueryClient;
const box: { seen: { zone: string; ready: boolean; state: string } } = { seen: { zone: "", ready: false, state: "" } };
function Probe() {
  const clock = useTeamClock();
  useEffect(() => {
    box.seen = clock;
  });
  return null;
}
// the clock reads ONLY `/v1/inbox-desk/team-zone`: { hoursTimeZone, businessTimeZone }
const answer = (over: Record<string, unknown>) => h.get.mockResolvedValue({ hoursTimeZone: null, businessTimeZone: null, ...over });
const render = async () => {
  await act(async () => root.render(<QueryClientProvider client={qc}><Probe /></QueryClientProvider>));
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
};

beforeEach(() => {
  host = document.createElement("div");
  root = createRoot(host);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  h.biz = { _id: "b1" };
  setTeamTimeZone(null);
  h.get.mockReset();
  h.put.mockReset();
  h.authLoading = false;
});
afterEach(() => act(() => root.unmount()));

describe("the team clock", () => {
  it("the business's own zone first (the team hours sit on it), then the hours' zone, then UTC", async () => {
    answer({ hoursTimeZone: "Europe/London", businessTimeZone: "America/New_York" });
    await render();
    expect(box.seen).toMatchObject({ zone: "America/New_York", ready: true, state: "ready" });
    qc.clear();
    h.biz = { _id: "b2" };
    answer({ businessTimeZone: "America/New_York" });
    await render();
    expect(box.seen).toMatchObject({ zone: "America/New_York", ready: true });
    qc.clear();
    h.biz = { _id: "b3" };
    answer({ businessTimeZone: null });
    await render();
    expect(box.seen).toMatchObject({ zone: DEFAULT_TEAM_TIME_ZONE, ready: true });
  });

  it("`unset` is true only when the api answered and no zone is known (Create must not schedule on UTC)", async () => {
    answer({ businessTimeZone: null, hoursTimeZone: null });
    await render();
    expect((box.seen as { unset?: boolean }).unset).toBe(true);
    qc.clear();
    answer({ businessTimeZone: "Europe/London" });
    await render();
    expect((box.seen as { unset?: boolean }).unset).toBe(false);
  });

  it("an unreadable zone name is skipped, not trusted", async () => {
    answer({ hoursTimeZone: "Mars/Olympus", businessTimeZone: "Europe/London" });
    await render();
    expect(box.seen.zone).toBe("Europe/London");
  });

  it("is not ready until the settings answered, and a pending read never overwrites a held zone", async () => {
    answer({ businessTimeZone: "Europe/London" });
    await render();
    expect(teamTimeZone()).toBe("Europe/London");
    // the same business asks again and has no data yet (a new query key): the held zone is kept, not reset to India time
    h.get.mockReturnValue(new Promise(() => {}));
    qc.removeQueries();
    await render();
    expect(box.seen.ready).toBe(false);
    expect(teamTimeZone()).toBe("Europe/London");
  });

  it("a failed read is NOT ready: it is a failure to show, never a quiet India time", async () => {
    h.get.mockRejectedValue(new Error("down"));
    await render();
    expect(box.seen).toMatchObject({ ready: false, state: "failed" });
  });

  it("no business means no answer to wait for: it says so instead of staying loading for ever", async () => {
    h.biz = {} as { _id: string };
    await render();
    expect(box.seen).toMatchObject({ ready: false, state: "no-business" });
    expect(h.get).not.toHaveBeenCalled();
  });

  it("another business never reads the first one's zone while its own answer is on the way", async () => {
    answer({ businessTimeZone: "Europe/London" });
    await render();
    expect(box.seen.zone).toBe("Europe/London");
    h.biz = { _id: "b2" };
    h.get.mockReturnValue(new Promise(() => {}));
    await render();
    expect(box.seen).toMatchObject({ zone: DEFAULT_TEAM_TIME_ZONE, ready: false, state: "loading" });
  });

  it("reads only the zone endpoint, never the WhatsApp half of the settings", async () => {
    answer({ businessTimeZone: "Europe/London" });
    await render();
    expect(h.get.mock.calls.map((c) => c[0])).toEqual(["/v1/inbox-desk/team-zone"]);
  });

  it("a sibling with no business cannot change the zone this hook returns, and never resets the held zone", async () => {
    answer({ businessTimeZone: "Europe/London" });
    await render();
    expect(box.seen.zone).toBe("Europe/London");
    h.biz = {} as { _id: string };
    await render();
    expect(box.seen.state).toBe("no-business");
    expect(teamTimeZone()).toBe("Europe/London"); // the last real business's zone stays until a DIFFERENT real business is shown
  });

  it("while auth is still resolving the business it is loading, not 'no business'; no business is said only once auth has settled", async () => {
    h.biz = {} as { _id: string };
    h.authLoading = true;
    await render();
    expect(box.seen).toMatchObject({ ready: false, state: "loading" });
    h.authLoading = false;
    await render();
    expect(box.seen.state).toBe("no-business");
  });

  it("saving the team hours reads the zone again, not only the settings", async () => {
    answer({ hoursTimeZone: "Europe/London" });
    h.put.mockResolvedValue({ settings: {} });
    const saveBox: { save: null | (() => void) } = { save: null };
    function Saver() {
      const m = useSaveDeskSettings();
      useEffect(() => {
        saveBox.save = () => m.mutate({ days: [], availableUserIds: [], awayMessage: "", smartTagRules: [], routingRules: [] } as never);
      });
      return null;
    }
    await act(async () => root.render(<QueryClientProvider client={qc}><Probe /><Saver /></QueryClientProvider>));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(box.seen.zone).toBe("Europe/London");
    answer({ hoursTimeZone: "Asia/Dubai" });
    await act(async () => { saveBox.save!(); await new Promise((r) => setTimeout(r, 50)); });
    expect(box.seen.zone).toBe("Asia/Dubai");
  });
});
