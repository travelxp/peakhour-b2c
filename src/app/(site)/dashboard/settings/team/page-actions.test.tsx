// @vitest-environment jsdom
/**
 * Settings > Team page, the actions that end with the WRITE (review round 13): busy ends before the read after a save, so Role, Remove and Revoke must already be right on screen
 * (a second click would be a 404 NOT_MEMBER), and the invitation dates wait for the business zone.
 * REAL: the page. DOUBLED: the api calls, the session, the query client, the toast, and the two cards (reduced to buttons that call the page's handlers, so no popup is needed).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { TeamAreasAnswer, TeamMember } from "@/lib/auth";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const member = (userId: string, name: string, role = "editor", areas: string[] = []): TeamMember => ({ userId, email: `${name.toLowerCase()}@x.co`, name, role, lastLoginAt: null, isOwner: false, areas } as TeamMember);
const asha = { ...member("o", "Asha", "owner"), isOwner: true } as TeamMember;
const areasAnswer = { areas: [], owner: { userId: "o", name: "Asha" }, timeZone: "Asia/Kolkata", timeZoneInForce: "Asia/Kolkata", zoneIsFallback: false, defaultDailyAt: "09:00" } as unknown as TeamAreasAnswer;
const never = () => new Promise<never>(() => undefined);
type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void };
const defer = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

const getTeamMembers = vi.fn();
const getTeamAreas = vi.fn();
const getPendingInvites = vi.fn();
const updateMemberRole = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({}));
const updateMemberAreas = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({}));
const removeMember = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({}));
const revokeInvite = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getTeamMembers: (...a: unknown[]) => getTeamMembers(...a),
  getTeamAreas: (...a: unknown[]) => getTeamAreas(...a),
  getPendingInvites: (...a: unknown[]) => getPendingInvites(...a),
  updateMemberAreas: (...a: unknown[]) => updateMemberAreas(...a),
  updateMemberRole: (...a: unknown[]) => updateMemberRole(...a),
  removeMember: (...a: unknown[]) => removeMember(...a),
  updateAreaTelling: async () => ({}),
  inviteTeamMember: async () => ({}),
  resendInvite: async () => ({}),
  revokeInvite: (...a: unknown[]) => revokeInvite(...a),
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "org1" }, orgs: [{ _id: "org1", role: "owner" }], user: { _id: "o" }, isLoading: false }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: async () => undefined }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (d: string, o?: { timeZone?: string }) => `${d}@${o?.timeZone ?? "own"}` }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("./_components/members-card", () => ({
  MembersCard: (p: { members: TeamMember[]; busyUserIds: ReadonlySet<string>; onRole: (id: string, r: string) => void; onAreas: (id: string, a: string[]) => void; onRemove: (id: string) => void }) => (
    <ul>
      {p.members.map((m) => (
        <li key={m.userId} data-member={m.userId} data-role={m.role} data-areas={(m.areas ?? []).join(",")}>
          <button type="button" data-act={`viewer-${m.userId}`} onClick={() => p.onRole(m.userId, "viewer")}>viewer</button>
          <button type="button" data-act={`role-${m.userId}`} disabled={p.busyUserIds.has(m.userId)} onClick={() => p.onRole(m.userId, "admin")}>role</button>
          <button type="button" data-act={`areas-${m.userId}`} onClick={() => p.onAreas(m.userId, ["support"])}>areas</button>
          <button type="button" data-act={`remove-${m.userId}`} disabled={p.busyUserIds.has(m.userId)} onClick={() => p.onRemove(m.userId)}>remove</button>
        </li>
      ))}
    </ul>
  ),
}));
vi.mock("./_components/invite-card", () => ({
  InviteCard: (p: { invites: Array<{ email: string; createdAt: string }>; onRevoke: (e: string) => void; formatDate: (d: string) => string; dateZone?: string }) => (
    <div data-zone={p.dateZone}>
      {p.invites.map((i) => (
        <span key={i.email} data-invite={i.email} data-date={p.formatDate(i.createdAt)}>
          <button type="button" data-act={`revoke-${i.email}`} onClick={() => p.onRevoke(i.email)}>revoke</button>
        </span>
      ))}
    </div>
  ),
}));

const { default: Page } = await import("./page");

let host: HTMLDivElement;
let root: Root;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const q = (sel: string) => host.querySelector<HTMLElement>(sel);
const click = (act_: string) => act(async () => q(`[data-act="${act_}"]`)!.click());

beforeEach(() => {
  for (const f of [getTeamMembers, getTeamAreas, getPendingInvites, updateMemberRole, updateMemberAreas, removeMember, revokeInvite]) f.mockReset();
  updateMemberAreas.mockResolvedValue({});
  getTeamAreas.mockResolvedValue(areasAnswer);
  getPendingInvites.mockResolvedValue({ invites: [] });
  updateMemberRole.mockResolvedValue({});
  removeMember.mockResolvedValue({});
  revokeInvite.mockResolvedValue({});
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Settings > Team actions end with the write", () => {
  it("★A ROLE IS ON SCREEN WHEN THE WRITE IS ANSWERED, and the person is free: the read after it never has to answer", async () => {
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph")] }).mockImplementation(never);
    await act(async () => root.render(<Page />));
    await flush();
    await click("role-m1");
    await flush();
    expect(q('[data-member="m1"]')!.getAttribute("data-role")).toBe("admin");
    expect((q('[data-act="role-m1"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it("★A READ THAT LANDS WITH THE OLD ROLE WHILE THE ROLE SAVE IS OUT CANNOT PUT IT BACK (pending-role overlay)", async () => {
    const save = defer<unknown>();
    const lateRead = defer<{ members: TeamMember[] }>();
    updateMemberRole.mockImplementationOnce(() => save.promise);
    // Priya's own save is also out, so no newer read supersedes the one her choice started at once
    updateMemberAreas.mockImplementationOnce(() => never());
    // 1st: the page's read; 2nd: the read that ANOTHER person's save starts at once, after the role was chosen: the api has not applied the role yet, so it answers with the OLD one
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph"), member("m2", "Priya")] }).mockReturnValueOnce(lateRead.promise).mockImplementation(never);
    await act(async () => root.render(<Page />));
    await flush();
    await click("role-m1");
    expect(q('[data-member="m1"]')!.getAttribute("data-role")).toBe("admin");
    await click("areas-m2");
    await act(async () => lateRead.resolve({ members: [asha, member("m1", "Joseph"), member("m2", "Priya", "editor", ["support"])] }));
    await flush();
    expect(q('[data-member="m1"]')!.getAttribute("data-role")).toBe("admin");
    await act(async () => save.resolve({}));
  });

  it("★A PENDING VIEWER ROLE EMPTIES THE AREAS LAST (review round 14): a pending area save for the same person cannot bring areas back over it", async () => {
    const roleSave = defer<unknown>();
    const lateRead = defer<{ members: TeamMember[] }>();
    updateMemberRole.mockImplementationOnce(() => roleSave.promise);
    updateMemberAreas.mockImplementationOnce(() => never());
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", "editor", ["support"])] }).mockReturnValueOnce(lateRead.promise).mockImplementation(never);
    await act(async () => root.render(<Page />));
    await flush();
    await click("viewer-m1");
    await click("areas-m1");
    await act(async () => lateRead.resolve({ members: [asha, member("m1", "Joseph", "editor", ["support"])] }));
    await flush();
    expect(q('[data-member="m1"]')!.getAttribute("data-role")).toBe("viewer");
    expect(q('[data-member="m1"]')!.getAttribute("data-areas")).toBe("");
    await act(async () => roleSave.resolve({}));
  });

  it("★A REMOVED MEMBER LEAVES THE LIST WHEN THE WRITE IS ANSWERED: no second Remove can be sent for them", async () => {
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph")] }).mockImplementation(never);
    await act(async () => root.render(<Page />));
    await flush();
    await click("remove-m1");
    await flush();
    expect(q('[data-member="m1"]')).toBeNull();
    expect(removeMember).toHaveBeenCalledTimes(1);
    expect(q('[data-member="o"]')).not.toBeNull();
  });

  it("★A REVOKED INVITATION LEAVES THE LIST WHEN THE WRITE IS ANSWERED", async () => {
    getTeamMembers.mockResolvedValueOnce({ members: [asha] }).mockImplementation(never);
    getPendingInvites.mockResolvedValueOnce({ invites: [{ email: "new@x.co", role: "editor", invitedBy: "o", createdAt: "2026-12-01T23:30:00Z", expiresAt: "2026-12-08T23:30:00Z" }] }).mockImplementation(never);
    await act(async () => root.render(<Page />));
    await flush();
    expect(q('[data-invite="new@x.co"]')).not.toBeNull();
    await click("revoke-new@x.co");
    await flush();
    expect(q('[data-invite="new@x.co"]')).toBeNull();
  });
});

describe("invitation dates wait for the business zone", () => {
  const invite = [{ email: "new@x.co", role: "editor", invitedBy: "o", createdAt: "2026-12-01T23:30:00Z", expiresAt: "2026-12-08T23:30:00Z" }];
  beforeEach(() => {
    getTeamMembers.mockResolvedValue({ members: [asha] });
    getPendingInvites.mockResolvedValue({ invites: invite });
  });
  it("is held while the zone is still being read, then written in the business zone", async () => {
    const zone = defer<TeamAreasAnswer>();
    getTeamAreas.mockReturnValue(zone.promise);
    await act(async () => root.render(<Page />));
    await flush();
    expect(q("[data-zone]")!.getAttribute("data-zone")).toBe("loading");
    await act(async () => zone.resolve({ ...areasAnswer, timeZone: "America/New_York", timeZoneInForce: "America/New_York" } as TeamAreasAnswer));
    await flush();
    expect(q("[data-zone]")!.getAttribute("data-zone")).toBe("ready");
    expect(q('[data-invite="new@x.co"]')!.getAttribute("data-date")).toContain("@America/New_York");
  });
  it("★KEEPS THE LAST ZONE READ (review round 14): a refresh that cannot read it does not turn dates already shown into a Retry", async () => {
    getTeamAreas.mockResolvedValueOnce({ ...areasAnswer, timeZone: "America/New_York", timeZoneInForce: "America/New_York" } as TeamAreasAnswer).mockRejectedValue(new Error("offline"));
    getTeamMembers.mockReset();
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph")] }).mockResolvedValue({ members: [asha, member("m1", "Joseph")] });
    await act(async () => root.render(<Page />));
    await flush();
    expect(q("[data-zone]")!.getAttribute("data-zone")).toBe("ready");
    await click("areas-m1");
    await flush();
    expect(getTeamAreas.mock.calls.length).toBeGreaterThan(1);
    expect(q("[data-zone]")!.getAttribute("data-zone")).toBe("ready");
    expect(q('[data-invite="new@x.co"]')!.getAttribute("data-date")).toContain("@America/New_York");
  });
  it("is unreadable (never the person's own zone) when the areas read fails or the zone could not be read", async () => {
    getTeamAreas.mockRejectedValue(new Error("offline"));
    await act(async () => root.render(<Page />));
    await flush();
    expect(q("[data-zone]")!.getAttribute("data-zone")).toBe("unreadable");
    act(() => root.unmount());
    root = createRoot(host);
    getTeamAreas.mockResolvedValue({ ...areasAnswer, timeZone: null, timeZoneInForce: undefined, timeZoneUnreadable: true } as unknown as TeamAreasAnswer);
    await act(async () => root.render(<Page />));
    await flush();
    expect(q("[data-zone]")!.getAttribute("data-zone")).toBe("unreadable");
  });
});
