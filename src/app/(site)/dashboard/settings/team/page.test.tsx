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

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const defer = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const getTeamMembers = vi.fn();
const getTeamAreas = vi.fn();
const inviteTeamMember = vi.fn();
const updateMemberAreas = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getTeamMembers: (...a: unknown[]) => getTeamMembers(...a),
  getTeamAreas: (...a: unknown[]) => getTeamAreas(...a),
  getPendingInvites: async () => ({ invites: [] }),
  updateMemberAreas: (...a: unknown[]) => updateMemberAreas(...(a as [])),
  updateMemberRole: async () => ({}),
  removeMember: async () => ({}),
  updateAreaTelling: async () => ({}),
  inviteTeamMember: (...a: unknown[]) => inviteTeamMember(...a),
  resendInvite: async () => ({}),
  revokeInvite: async () => ({}),
}));
const session = vi.hoisted(() => ({ orgId: "org1" as string | null, loading: false, role: "owner" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: session.orgId ? { _id: session.orgId } : null, orgs: session.orgId ? [{ _id: session.orgId, role: session.role }] : [], user: { _id: "o" }, isLoading: session.loading }) }));
const invalidate = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: invalidate }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (d: string) => d }) }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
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
  updateMemberAreas.mockImplementation(async () => ({}));
  session.orgId = "org1";
  session.loading = false;
  session.role = "owner";
  toast.success.mockClear();
  toast.error.mockClear();
  inviteTeamMember.mockReset();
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
    // and there is a Try again that reads once more
    const calls = getTeamMembers.mock.calls.length;
    getTeamMembers.mockResolvedValue({ members: [asha, member("m1", "Joseph", ["sales"])] });
    const again = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Try again")!;
    await act(async () => again.click());
    await flush();
    expect(getTeamMembers.mock.calls.length).toBeGreaterThan(calls);
    expect(host.textContent).not.toContain("Could not refresh the list");
  });

  it("★A SAVED CHOICE SHOWS AT ONCE AND SURVIVES A READ THAT IS DISCARDED: the chip is on before any read answers, and busy lasts until a read has really been shown", async () => {
    const stuck = defer<{ members: TeamMember[] }>();
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", [])] }).mockReturnValueOnce(stuck.promise);
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => chip("Areas of Joseph", "Sales").click());
    // the save is answered, its read is still out: the new choice is already on screen, and Joseph is still busy
    expect(chip("Areas of Joseph", "Sales").getAttribute("aria-pressed")).toBe("true");
    expect(chip("Areas of Joseph", "Sales").disabled).toBe(true);
    await act(async () => stuck.resolve({ members: [asha, member("m1", "Joseph", ["sales"])] }));
    await flush();
    expect(chip("Areas of Joseph", "Sales").disabled).toBe(false);
    expect(chip("Areas of Joseph", "Sales").getAttribute("aria-pressed")).toBe("true");
  });

  it("a save that fails puts the old choice back", async () => {
    // the re-read after the failed save fails too, so only the put-back can restore the old choice
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", ["support"])] }).mockRejectedValue(new Error("offline"));
    updateMemberAreas.mockRejectedValue(new Error("no"));
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => chip("Areas of Joseph", "Sales").click());
    await flush();
    expect(chip("Areas of Joseph", "Sales").getAttribute("aria-pressed")).toBe("false");
    expect(chip("Areas of Joseph", "Support").getAttribute("aria-pressed")).toBe("true");
  });

  it("★AN OLDER READ STILL IN FLIGHT CANNOT LAND OVER A CHOICE JUST MADE: while Joseph's read is out, Priya's chip is pressed and stays pressed when that read lands with Priya empty", async () => {
    const joseph = member("m1", "Joseph", ["support"]);
    const priya = member("m2", "Priya", []);
    const older = defer<{ members: TeamMember[] }>();
    const priyaSave = defer<unknown>();
    getTeamMembers.mockResolvedValueOnce({ members: [asha, joseph, priya] }).mockReturnValueOnce(older.promise).mockResolvedValue({ members: [asha, member("m1", "Joseph", ["support", "sales"]), member("m2", "Priya", ["support"])] });
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => chip("Areas of Joseph", "Sales").click()); // Joseph's save is answered; his read is the slow one
    updateMemberAreas.mockImplementationOnce(() => priyaSave.promise);
    await act(async () => chip("Areas of Priya", "Support").click()); // Priya's save is still being answered
    expect(chip("Areas of Priya", "Support").getAttribute("aria-pressed")).toBe("true");
    // the older read lands with Priya empty: it is superseded and must not undo her choice
    await act(async () => older.resolve({ members: [asha, member("m1", "Joseph", ["support", "sales"]), member("m2", "Priya", [])] }));
    await flush();
    expect(chip("Areas of Priya", "Support").getAttribute("aria-pressed")).toBe("true");
    await act(async () => priyaSave.resolve({}));
    await flush();
    expect(chip("Areas of Priya", "Support").getAttribute("aria-pressed")).toBe("true");
  });

  it("★A CHOICE THAT STARTS NO READ FREES NOBODY EARLY: Joseph's save is answered and his read is out; Priya picks (her save is still out); his read lands DISCARDED; Joseph stays busy until a read has really been shown", async () => {
    const joseph = member("m1", "Joseph", ["support"]);
    const priya = member("m2", "Priya", []);
    const josephsRead = defer<{ members: TeamMember[] }>();
    const priyaSave = defer<unknown>();
    getTeamMembers.mockResolvedValueOnce({ members: [asha, joseph, priya] }).mockReturnValueOnce(josephsRead.promise).mockResolvedValue({ members: [asha, member("m1", "Joseph", ["support", "sales"]), member("m2", "Priya", ["support"])] });
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => chip("Areas of Joseph", "Sales").click());
    updateMemberAreas.mockImplementationOnce(() => priyaSave.promise);
    await act(async () => chip("Areas of Priya", "Support").click()); // bumps the counter; her own read has not started
    await act(async () => josephsRead.resolve({ members: [asha, member("m1", "Joseph", ["support", "sales"]), member("m2", "Priya", [])] }));
    await flush();
    // nothing newer has been shown yet: the stale answer was thrown away, so Joseph is still waiting
    expect(chip("Areas of Joseph", "Support").disabled).toBe(true);
    await act(async () => priyaSave.resolve({}));
    await flush();
    expect(chip("Areas of Joseph", "Support").disabled).toBe(false);
    expect(chip("Areas of Priya", "Support").disabled).toBe(false);
    expect(chip("Areas of Priya", "Support").getAttribute("aria-pressed")).toBe("true");
  });

  it("★A SAVE THAT FAILS AFTER THE ORGANIZATION CHANGED PUTS NOTHING BACK into the new organization's list", async () => {
    const stuckSave = defer<unknown>();
    getTeamMembers
      .mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", [])] }) // org1
      .mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", ["support"])] }) // org2
      .mockRejectedValue(new Error("offline")); // later reads fail, so only a put-back could change the list
    await act(async () => root.render(<Page />));
    await flush();
    updateMemberAreas.mockImplementationOnce(() => stuckSave.promise);
    await act(async () => chip("Areas of Joseph", "Sales").click());
    session.orgId = "org2";
    await act(async () => root.render(<Page />));
    await flush();
    expect(chip("Areas of Joseph", "Support").getAttribute("aria-pressed")).toBe("true");
    // the org1 save now FAILS: its put-back (Joseph with no areas) belongs to org1, not to the list on screen
    await act(async () => stuckSave.reject(new Error("no")));
    await flush();
    expect(chip("Areas of Joseph", "Support").getAttribute("aria-pressed")).toBe("true");
  });

  it("★WITH NO ORGANIZATION THE PAGE SAYS SO, not a skeleton that never ends; while the session is still loading it is the skeleton", async () => {
    session.orgId = null;
    await act(async () => root.render(<Page />));
    await flush();
    expect(host.textContent).toContain("No organization yet");
    expect(host.querySelector('[aria-label="Loading your team"]')).toBeNull();
    expect(getTeamMembers).not.toHaveBeenCalled();
    session.loading = true;
    await act(async () => root.render(<Page />));
    await flush();
    expect(host.textContent).not.toContain("No organization yet");
  });

  it("★SWITCHING ORGANIZATION CLEARS THE BUSY STATE: a person whose save was still out in the first org is not stuck 'busy' in the second", async () => {
    const stuckSave = defer<unknown>();
    getTeamMembers.mockResolvedValue({ members: [asha, member("m1", "Joseph", [])] });
    await act(async () => root.render(<Page />));
    await flush();
    updateMemberAreas.mockImplementationOnce(() => stuckSave.promise);
    await act(async () => chip("Areas of Joseph", "Sales").click());
    expect(chip("Areas of Joseph", "Sales").disabled).toBe(true);
    session.orgId = "org2";
    await act(async () => root.render(<Page />));
    await flush();
    expect(chip("Areas of Joseph", "Sales").disabled).toBe(false);
  });

  it("★A CHANGE OF THE SIGNED-IN PERSON'S ROLE ONLY RE-READS: the list stays on screen (it is not blanked) while the new read is out", async () => {
    getTeamMembers.mockResolvedValue({ members: [asha, member("m1", "Joseph", [])] });
    await act(async () => root.render(<Page />));
    await flush();
    expect(host.textContent).toContain("Joseph");
    const slow = defer<unknown>();
    getTeamMembers.mockImplementationOnce(() => slow.promise);
    session.role = "editor"; // no longer an admin: isAdmin changes, the organization does not
    await act(async () => root.render(<Page />));
    expect(getTeamMembers).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain("Joseph");
  });

  it("★A FAILED MEMBERS READ OFFERS TRY AGAIN, and the button reads again", async () => {
    getTeamMembers.mockRejectedValueOnce(new Error("down")).mockResolvedValue({ members: [asha, member("m1", "Joseph", [])] });
    await act(async () => root.render(<Page />));
    await flush();
    const retry = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes("Try again"))!;
    expect(retry).toBeTruthy();
    await act(async () => retry.click());
    await flush();
    expect(host.textContent).toContain("Joseph");
  });

  it("★WHEN THE ORGANIZATION GOES AWAY NOBODY KEEPS WAITING FOR A READ: a save whose read was discarded is let go (it finishes), not left waiting for a read that can never come", async () => {
    const readHang = defer<unknown>();
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", []), member("m2", "Priya", [])] });
    await act(async () => root.render(<Page />));
    await flush();
    invalidate.mockClear();
    // Joseph's save is answered and his own read is out (it will be discarded: Priya's choice supersedes it)
    getTeamMembers.mockImplementationOnce(() => readHang.promise);
    await act(async () => chip("Areas of Joseph", "Sales").click());
    await flush();
    updateMemberAreas.mockImplementationOnce(() => new Promise(() => undefined));
    await act(async () => chip("Areas of Priya", "Sales").click());
    await act(async () => readHang.resolve({ members: [asha] }));
    await flush();
    expect(invalidate).not.toHaveBeenCalled(); // Joseph still waits for a read that was really shown
    session.orgId = null;
    await act(async () => root.render(<Page />));
    await flush();
    expect(invalidate).toHaveBeenCalledTimes(1); // released
  });

  it("★THE INVITE FORM STARTS EMPTY IN ANOTHER ORGANIZATION: an address typed for the first is not carried over", async () => {
    getTeamMembers.mockResolvedValue({ members: [asha] });
    await act(async () => root.render(<Page />));
    await flush();
    const typeEmail = async () => {
      const input = host.querySelector<HTMLInputElement>('input[type="email"]')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "new@x.co");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      return input;
    };
    expect((await typeEmail()).value).toBe("new@x.co");
    session.orgId = "org2";
    await act(async () => root.render(<Page />));
    await flush();
    expect(host.querySelector<HTMLInputElement>('input[type="email"]')!.value).toBe("");
  });

  it("★A MESSAGE FOR A SAVE STARTED IN ANOTHER ORGANIZATION IS NOT SHOWN: neither its success nor its failure", async () => {
    getTeamMembers.mockResolvedValue({ members: [asha] });
    const slow = defer<unknown>();
    inviteTeamMember.mockImplementationOnce(() => slow.promise);
    await act(async () => root.render(<Page />));
    await flush();
    const input = host.querySelector<HTMLInputElement>('input[type="email"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "new@x.co");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    session.orgId = "org2";
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => slow.resolve({ expiresAt: new Date(Date.now() + 3 * 86_400_000).toISOString() }));
    await flush();
    expect(toast.success).not.toHaveBeenCalled();
    // and a failed save too
    getTeamMembers.mockResolvedValue({ members: [asha, member("m1", "Joseph", [])] });
    session.orgId = "org1";
    await act(async () => root.render(<Page />));
    await flush();
    const fail = defer<unknown>();
    updateMemberAreas.mockImplementationOnce(() => fail.promise);
    await act(async () => chip("Areas of Joseph", "Sales").click());
    session.orgId = "org2";
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => fail.reject(new Error("boom")));
    await flush();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("★THE INVITE TOAST IS WRITTEN HERE from the api's expiresAt, not from the api's message", async () => {
    getTeamMembers.mockResolvedValue({ members: [asha] });
    inviteTeamMember.mockResolvedValue({ message: "SOMETHING THE API SAID", expiresAt: new Date(Date.now() + 3 * 86_400_000 + 3_600_000).toISOString() });
    await act(async () => root.render(<Page />));
    await flush();
    const input = host.querySelector<HTMLInputElement>('input[type="email"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "new@x.co");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await flush();
    expect(toast.success).toHaveBeenCalledWith("Invitation sent to new@x.co, with a link that works for 3 days.");
  });

  it("★ANOTHER ORGANIZATION STARTS CLEAN AND IS READ AGAIN: the first org's people never show under the second", async () => {
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", [])] }).mockResolvedValue({ members: [asha, member("m9", "Meera", [])] });
    await act(async () => root.render(<Page />));
    await flush();
    expect(host.textContent).toContain("Joseph");
    session.orgId = "org2";
    await act(async () => root.render(<Page />));
    await flush();
    expect(getTeamMembers).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain("Meera");
    expect(host.textContent).not.toContain("Joseph");
  });

  it("a failed AREAS read does not claim the members could not be refreshed (only the members read decides that)", async () => {
    getTeamMembers.mockResolvedValue({ members: [asha, member("m1", "Joseph", [])] });
    getTeamAreas.mockRejectedValue(new Error("offline"));
    await act(async () => root.render(<Page />));
    await flush();
    expect(host.textContent).not.toContain("Could not refresh the list");
  });
});
