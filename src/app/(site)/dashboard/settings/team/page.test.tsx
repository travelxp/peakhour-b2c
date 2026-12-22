// @vitest-environment jsdom
/**
 * Settings > Team page: two quick saves on different people, and a slow older read that must never overwrite a newer one.
 * REAL: the page and its cards. DOUBLED: the api calls, the session, the query client and the toast (nothing reaches the network).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { TeamAreasAnswer, TeamMember } from "@/lib/auth";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const member = (userId: string, name: string, areas: string[], over: Partial<TeamMember> = {}): TeamMember => ({ userId, email: `${name.toLowerCase()}@x.co`, name, role: "editor", lastLoginAt: null, isOwner: false, areas: areas as never, ...over });
const asha = member("o", "Asha", [], { role: "owner", isOwner: true });
const areasAnswer = { areas: [], owner: { userId: "o", name: "Asha" }, timeZone: "Asia/Kolkata", defaultDailyAt: "09:00" } as unknown as TeamAreasAnswer;

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void };
const defer = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

const getTeamMembers = vi.fn();
const getTeamAreas = vi.fn();
const updateMemberAreas = vi.fn(async () => ({}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getTeamMembers: (...a: unknown[]) => getTeamMembers(...a),
  getTeamAreas: (...a: unknown[]) => getTeamAreas(...a),
  getPendingInvites: async () => ({ invites: [] }),
  updateMemberAreas: (...a: unknown[]) => updateMemberAreas(...(a as [])),
  updateMemberRole: async () => ({}),
  removeMember: async () => ({}),
  updateAreaTelling: async () => ({}),
  inviteTeamMember: async () => ({ message: "ok" }),
  resendInvite: async () => ({}),
  revokeInvite: async () => ({}),
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "org1" }, orgs: [{ _id: "org1", role: "owner" }], user: { _id: "o" } }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: async () => undefined }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (d: string) => d }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { default: Page } = await import("./page");

let host: HTMLDivElement;
let root: Root;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const group = (label: string) => host.querySelector<HTMLElement>(`[role="group"][aria-label="${label}"]`)!;
const chip = (label: string, text: string) => [...group(label).querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === text)!;

beforeEach(async () => {
  getTeamMembers.mockReset();
  getTeamAreas.mockReset();
  getTeamAreas.mockResolvedValue(areasAnswer);
  updateMemberAreas.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Settings > Team page", () => {
  it("★TWO QUICK SAVES ON DIFFERENT PEOPLE: each keeps its own busy state, and a slow OLDER read never overwrites the newer one", async () => {
    const joseph = member("m1", "Joseph", ["support"]);
    const priya = member("m2", "Priya", []);
    const slowOlder = defer<{ members: TeamMember[] }>();
    getTeamMembers
      .mockResolvedValueOnce({ members: [asha, joseph, priya] }) // the first read
      .mockReturnValueOnce(slowOlder.promise) // the read after Joseph's save: slow, and by the time it lands it is stale
      .mockResolvedValue({ members: [asha, member("m1", "Joseph", ["support", "sales"]), member("m2", "Priya", ["support"])] }); // the read after Priya's save: the newest truth
    await act(async () => root.render(<Page />));
    await flush();

    await act(async () => chip("Areas of Joseph", "Sales").click());
    // Joseph's save is waiting on its read: his chips are off, Priya's are on
    expect(chip("Areas of Joseph", "Support").disabled).toBe(true);
    expect(chip("Areas of Priya", "Support").disabled).toBe(false);

    await act(async () => chip("Areas of Priya", "Support").click());
    await flush();
    expect(chip("Areas of Priya", "Support").getAttribute("aria-pressed")).toBe("true");

    // the older read finally lands with Priya still empty: it must be ignored
    await act(async () => slowOlder.resolve({ members: [asha, member("m1", "Joseph", ["support", "sales"]), member("m2", "Priya", [])] }));
    await flush();
    expect(chip("Areas of Priya", "Support").getAttribute("aria-pressed")).toBe("true");
    // and Joseph is free again once his own read has landed
    expect(chip("Areas of Joseph", "Support").disabled).toBe(false);
  });

  it("a re-read that fails after a save says so, and the list stays", async () => {
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", [])] }).mockRejectedValue(new Error("offline"));
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => chip("Areas of Joseph", "Sales").click());
    await flush();
    expect(host.textContent).toContain("Could not refresh the list");
    expect(host.textContent).toContain("Joseph");
  });

  it("a failed AREAS read does not claim the members could not be refreshed (only the members read decides that)", async () => {
    getTeamMembers.mockResolvedValue({ members: [asha, member("m1", "Joseph", [])] });
    getTeamAreas.mockRejectedValue(new Error("offline"));
    await act(async () => root.render(<Page />));
    await flush();
    expect(host.textContent).not.toContain("Could not refresh the list");
  });
});
