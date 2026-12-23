import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
const st = vi.hoisted(() => ({
  can: true,
  caps: "ready" as "ready" | "loading" | "error",
  waiting: { data: [] as unknown[], isPending: false, isError: false, refetch: () => {} } as Record<string, unknown>,
}));
vi.mock("@/hooks/use-presence-edit", () => ({
  useEditCapabilities: () => ({ isPending: st.caps === "loading", isError: st.caps === "error", refetch: () => {}, data: st.caps === "ready" ? { can: { approve: st.can }, items: [] } : undefined }),
  useHolidayAutonomy: () => ({ isPending: false, isError: false, data: { mode: "ask", canSet: st.can, modes: ["off", "ask", "auto"] } }),
  useHolidaySet: () => ({ setMode: { mutate() {}, isPending: false, isError: false }, prepare: { mutate() {}, isPending: false, isError: false }, approve: { mutate() {}, isPending: false, isError: false } }),
  useWaitingHoliday: () => st.waiting,
}));
vi.mock("@/lib/keep-in-view", () => ({ keepInViewInBrowser: () => () => {} }));
const { HolidaySetCard } = await import("./holiday-set-card");

const change = (id: string, listingId: string) => ({ id, listingId, network: "net", field: "specialHours", status: "proposed" });
const html = () => renderToStaticMarkup(<HolidaySetCard listingId="L1" />);

afterEach(() => { st.caps = "ready"; });

describe("the holiday set card says who can choose Send by itself", () => {
  it("says it is set there and is for owners and admins only", () => {
    st.can = true;
    st.waiting = { data: [], isPending: false, isError: false, refetch() {} };
    const h = html();
    expect(h).toContain("Ask me first · Send by itself. Only owners and admins can choose Send by itself.");
    expect(h).not.toContain("Settings › Autonomy");
    expect(h).not.toMatch(/<fieldset[^>]*disabled/);
  });
  it("a viewer or member sees the choices disabled (the api refuses their write with 403)", () => {
    st.can = false;
    st.waiting = { data: [], isPending: false, isError: false, refetch() {} };
    expect(html()).toMatch(/<fieldset[^>]*disabled/);
  });
});

describe("the holiday set card shows and approves the changes already waiting", () => {
  it("an approver sees every waiting place and one Approve button for all of them", () => {
    st.can = true;
    st.waiting = { data: [change("c1", "aaaa1111"), change("c2", "bbbb2222")], isPending: false, isError: false, refetch() {} };
    const h = html();
    expect(h).toContain("Places in this holiday set");
    expect(h).toContain("1111");
    expect(h).toContain("2222");
    expect(h).toContain("Approve and send to 2 places");
    expect(h).toContain('id="holiday-set"');
  });
  it("says when none are waiting", () => {
    st.can = true;
    st.waiting = { data: [], isPending: false, isError: false, refetch() {} };
    expect(html()).toContain("No holiday hours are waiting for your approval.");
  });
  it("a failed read is an error with Try again, never an empty list", () => {
    st.can = true;
    st.waiting = { data: undefined, isPending: false, isError: true, refetch() {} };
    const h = html();
    expect(h).toContain("could not read the holiday hours waiting");
    expect(h).toContain("Try again");
    expect(h).not.toContain("No holiday hours are waiting");
  });
  it("someone who cannot approve is sent to Requests and gets no approve button", () => {
    st.can = false;
    st.waiting = { data: [change("c1", "aaaa1111")], isPending: false, isError: false, refetch() {} };
    const h = html();
    expect(h).toContain("/dashboard/presence/requests");
    expect(h).not.toContain("Approve and send");
  });
  it("while what you can approve is still loading it says so and does not claim you cannot approve", () => {
    st.can = false;
    st.caps = "loading";
    st.waiting = { data: undefined, isPending: false, isError: false, refetch() {} };
    const h = html();
    expect(h).toContain("Checking what you can approve");
    expect(h).not.toContain("Only an owner or admin can approve");
  });
  it("a failed capabilities read is an error with Try again, not a missing permission", () => {
    st.can = false;
    st.caps = "error";
    st.waiting = { data: undefined, isPending: false, isError: false, refetch() {} };
    const h = html();
    expect(h).toContain("could not check what you can approve");
    expect(h).toContain("Try again");
    expect(h).not.toContain("Only an owner or admin can approve");
  });
});
