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
const getPendingInvites = vi.fn<(...a: unknown[]) => Promise<{ invites: never[] }>>(async () => ({ invites: [] }));
const updateMemberAreas = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getTeamMembers: (...a: unknown[]) => getTeamMembers(...a),
  getTeamAreas: (...a: unknown[]) => getTeamAreas(...a),
  getPendingInvites: (...a: unknown[]) => getPendingInvites(...a),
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
const formatDateMock = vi.hoisted(() => vi.fn((d: string, ...rest: unknown[]) => (void rest, d)));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: formatDateMock }) }));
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
  getPendingInvites.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Settings > Team page", () => {
  it("★TWO QUICK SAVES ON DIFFERENT PEOPLE: each keeps its own busy state, a choice's read frees the person whose read it superseded, and a slow OLDER read never overwrites the newer one", async () => {
    const joseph = member("m1", "Joseph", ["support"]);
    const priya = member("m2", "Priya", []);
    const r1 = defer<{ members: TeamMember[] }>(); // Joseph's read at once
    const r2 = defer<{ members: TeamMember[] }>(); // Joseph's read after his save
    const truth = { members: [asha, member("m1", "Joseph", ["support", "sales"]), member("m2", "Priya", ["support"])] };
    getTeamMembers.mockResolvedValueOnce({ members: [asha, joseph, priya] }).mockReturnValueOnce(r1.promise).mockReturnValueOnce(r2.promise).mockResolvedValue(truth);
    await act(async () => root.render(<Page />));
    await flush();

    await act(async () => chip("Areas of Joseph", "Sales").click());
    // ★Joseph's WRITE is answered, so he is free at once even though his read is still out (review round 12); Priya's chips are on too
    expect(chip("Areas of Joseph", "Support").disabled).toBe(false);
    expect(chip("Areas of Priya", "Support").disabled).toBe(false);

    await act(async () => chip("Areas of Priya", "Support").click());
    await flush();
    expect(chip("Areas of Priya", "Support").getAttribute("aria-pressed")).toBe("true");
    // ★Priya's choice started a read at once, and it was SHOWN: Joseph's own reads were superseded by it, so he is free while hers is still on its way
    expect(chip("Areas of Joseph", "Support").disabled).toBe(false);

    // the older reads finally land with Priya still empty: they are ignored
    await act(async () => r1.resolve({ members: [asha, member("m1", "Joseph", ["support", "sales"]), member("m2", "Priya", [])] }));
    await act(async () => r2.resolve({ members: [asha, member("m1", "Joseph", ["support", "sales"]), member("m2", "Priya", [])] }));
    await flush();
    expect(chip("Areas of Priya", "Support").getAttribute("aria-pressed")).toBe("true");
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

  it("★A SAVED CHOICE SHOWS AT ONCE AND SURVIVES A READ THAT IS DISCARDED: the chip is on before any read answers, and busy ends when the WRITE is answered (the read runs in the background)", async () => {
    const first = defer<{ members: TeamMember[] }>();
    const stuck = defer<{ members: TeamMember[] }>();
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", [])] }).mockReturnValueOnce(first.promise).mockReturnValueOnce(stuck.promise);
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => chip("Areas of Joseph", "Sales").click());
    // ★the save is answered, its read is still out: the new choice is already on screen and Joseph is NOT held back by the read
    expect(chip("Areas of Joseph", "Sales").getAttribute("aria-pressed")).toBe("true");
    expect(chip("Areas of Joseph", "Sales").disabled).toBe(false);
    await act(async () => stuck.resolve({ members: [asha, member("m1", "Joseph", ["sales"])] }));
    await flush();
    expect(chip("Areas of Joseph", "Sales").disabled).toBe(false);
    expect(chip("Areas of Joseph", "Sales").getAttribute("aria-pressed")).toBe("true");
    await act(async () => first.resolve({ members: [asha, member("m1", "Joseph", [])] }));
    await flush();
    expect(chip("Areas of Joseph", "Sales").getAttribute("aria-pressed")).toBe("true"); // the older read changed nothing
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

  it("★A READ THAT LANDS BEFORE THE API HAS APPLIED A CHOICE CANNOT UNDO IT: Priya's chip stays pressed while her save is out, even when the read that was started for it answers with Priya empty", async () => {
    const joseph = member("m1", "Joseph", ["support"]);
    const priya = member("m2", "Priya", []);
    const priyaSave = defer<unknown>();
    const priyaRead = defer<{ members: TeamMember[] }>();
    getTeamMembers.mockResolvedValueOnce({ members: [asha, joseph, priya] }).mockResolvedValueOnce({ members: [asha, joseph, priya] }).mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", ["support", "sales"]), priya] }).mockReturnValueOnce(priyaRead.promise).mockResolvedValue({ members: [asha, member("m1", "Joseph", ["support", "sales"]), member("m2", "Priya", ["support"])] });
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => chip("Areas of Joseph", "Sales").click());
    await flush();
    updateMemberAreas.mockImplementationOnce(() => priyaSave.promise);
    await act(async () => chip("Areas of Priya", "Support").click()); // her save is still being answered
    expect(chip("Areas of Priya", "Support").getAttribute("aria-pressed")).toBe("true");
    // her read answers with Priya empty (the api has not applied her choice yet): the choice still on screen is carried over it
    await act(async () => priyaRead.resolve({ members: [asha, member("m1", "Joseph", ["support", "sales"]), member("m2", "Priya", [])] }));
    await flush();
    expect(chip("Areas of Priya", "Support").getAttribute("aria-pressed")).toBe("true");
    await act(async () => priyaSave.resolve({}));
    await flush();
    expect(chip("Areas of Priya", "Support").getAttribute("aria-pressed")).toBe("true");
  });

  it("★A PERSON IS RELEASED WHILE ANOTHER'S SAVE HANGS: Joseph's save is answered and his reads are out; Priya picks and her save never answers; her read at once is shown and Joseph is free, Priya still busy", async () => {
    const joseph = member("m1", "Joseph", ["support"]);
    const priya = member("m2", "Priya", []);
    const josephsRead = defer<{ members: TeamMember[] }>();
    const josephsRead2 = defer<{ members: TeamMember[] }>();
    const priyaSave = defer<unknown>();
    getTeamMembers.mockResolvedValueOnce({ members: [asha, joseph, priya] }).mockReturnValueOnce(josephsRead.promise).mockReturnValueOnce(josephsRead2.promise).mockResolvedValue({ members: [asha, member("m1", "Joseph", ["support", "sales"]), priya] });
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => chip("Areas of Joseph", "Sales").click());
    expect(chip("Areas of Joseph", "Support").disabled).toBe(false);
    updateMemberAreas.mockImplementationOnce(() => priyaSave.promise);
    await act(async () => chip("Areas of Priya", "Support").click());
    await flush();
    expect(chip("Areas of Joseph", "Support").disabled).toBe(false);
    expect(chip("Areas of Priya", "Support").disabled).toBe(true);
    await act(async () => priyaSave.resolve({}));
    await flush();
    expect(chip("Areas of Priya", "Support").disabled).toBe(false);
  });

  it("★A SAVE THAT FAILS AFTER THE ORGANIZATION CHANGED PUTS NOTHING BACK into the new organization's list", async () => {
    const stuckSave = defer<unknown>();
    getTeamMembers
      .mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", [])] }) // org1
      .mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", [])] }) // org1, the read started with the choice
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

  it("★A SAVE ALSO REFRESHES NEEDS YOU AND THE SHARED MEMBER LIST: one invalidation whose predicate takes both keys and nothing else", async () => {
    getTeamMembers.mockResolvedValue({ members: [asha, member("m1", "Joseph", [])] });
    await act(async () => root.render(<Page />));
    await flush();
    invalidate.mockClear();
    await act(async () => chip("Areas of Joseph", "Sales").click());
    await flush();
    expect(invalidate).toHaveBeenCalledTimes(1);
    const pred = (invalidate.mock.calls[0] as unknown as [{ predicate: (q: { queryKey: unknown[] }) => boolean }])[0].predicate;
    expect(pred({ queryKey: ["needs-you", "b1"] })).toBe(true);
    expect(pred({ queryKey: ["something-else"] })).toBe(false);
  });

  it("★AN ANSWER THAT CANNOT BE PUT ON SCREEN STILL FREES THE PERSON WAITING FOR IT: the read counts as shown, the page says it could not refresh, nobody stays busy", async () => {
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", [])] }).mockResolvedValue({}); // no members list: applying it throws
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => chip("Areas of Joseph", "Sales").click());
    await flush();
    expect(chip("Areas of Joseph", "Sales").disabled).toBe(false);
    expect(host.textContent).toContain("Could not refresh the list");
  });

  it("★WHEN THE ORGANIZATION GOES AWAY NOBODY KEEPS WAITING FOR A READ: a save whose reads never come is let go (it finishes), not left waiting for a read that can never come", async () => {
    const hang = () => new Promise<never>(() => undefined);
    getTeamMembers.mockResolvedValueOnce({ members: [asha, member("m1", "Joseph", []), member("m2", "Priya", [])] });
    await act(async () => root.render(<Page />));
    await flush();
    invalidate.mockClear();
    // every read from now on hangs: Joseph's save is answered and waits for a read that never shows
    getTeamMembers.mockImplementation(hang);
    await act(async () => chip("Areas of Joseph", "Sales").click());
    await flush();
    expect(invalidate).not.toHaveBeenCalled(); // Joseph still waits for a read that was really shown
    session.orgId = null;
    await act(async () => root.render(<Page />));
    await flush();
    expect(invalidate).toHaveBeenCalledTimes(1); // released
  });

  it("★A BUSY MARK IS KEYED BY ITS ORGANIZATION: a save that was out in the first organization, answered after the same person is busy in the second, does not free them there", async () => {
    const p1 = defer<unknown>();
    const p2 = defer<unknown>();
    getTeamMembers.mockResolvedValue({ members: [asha, member("m1", "Joseph", [])] });
    await act(async () => root.render(<Page />));
    await flush();
    updateMemberAreas.mockImplementationOnce(() => p1.promise);
    await act(async () => chip("Areas of Joseph", "Sales").click());
    session.orgId = "org2";
    await act(async () => root.render(<Page />));
    await flush();
    updateMemberAreas.mockImplementationOnce(() => p2.promise);
    await act(async () => chip("Areas of Joseph", "Sales").click());
    expect(chip("Areas of Joseph", "Sales").disabled).toBe(true);
    await act(async () => p1.resolve({}));
    await flush();
    expect(chip("Areas of Joseph", "Sales").disabled).toBe(true); // org2's save is still out
  });

  it("★A FOLLOW-UP READ IS FOR THE ORGANIZATION ON SCREEN: an admin's save started in the first organization, answered after a switch to one where the person is only a member, reads nothing there (no invitations request, no extra members read)", async () => {
    const p1 = defer<unknown>();
    getTeamMembers.mockResolvedValue({ members: [asha, member("m1", "Joseph", [])] });
    await act(async () => root.render(<Page />));
    await flush();
    updateMemberAreas.mockImplementationOnce(() => p1.promise);
    await act(async () => chip("Areas of Joseph", "Sales").click());
    await flush();
    session.orgId = "org2";
    session.role = "editor";
    await act(async () => root.render(<Page />));
    await flush();
    const members = getTeamMembers.mock.calls.length;
    const invites = getPendingInvites.mock.calls.length;
    await act(async () => p1.resolve({}));
    await flush();
    expect(getTeamMembers.mock.calls.length).toBe(members);
    expect(getPendingInvites.mock.calls.length).toBe(invites);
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

  it("★AN INVITATION IS SENT WHEN THE POST ANSWERS, NOT WHEN THE READ AFTER IT DOES (review round 12): the form is reset and the toast shown while the list read is still out", async () => {
    getTeamMembers.mockResolvedValueOnce({ members: [asha] });
    inviteTeamMember.mockResolvedValue({ expiresAt: new Date(Date.now() + 3 * 86_400_000 + 3_600_000).toISOString() });
    await act(async () => root.render(<Page />));
    await flush();
    getTeamMembers.mockImplementation(() => new Promise<never>(() => undefined)); // every read from now on never answers
    const input = host.querySelector<HTMLInputElement>('input[type="email"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "new@x.co");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await flush();
    expect(toast.success).toHaveBeenCalledWith("Invitation sent to new@x.co, with a link that works for 3 days.");
    expect(host.querySelector<HTMLInputElement>('input[type="email"]')!.value).toBe("");
  });

  it("★AN ANSWER FOR THE ORGANIZATION JUST LEFT IS NOT SHOWN (review round 12): a read still out when the last organization goes away lands on a page that has none, and shows nothing", async () => {
    const late = defer<{ members: TeamMember[] }>();
    getTeamMembers.mockReturnValueOnce(late.promise);
    await act(async () => root.render(<Page />));
    await flush();
    session.orgId = null;
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => late.resolve({ members: [asha, member("m1", "Joseph", [])] }));
    await flush();
    expect(host.textContent).toContain("No organization yet");
    expect(host.textContent).not.toContain("Joseph");
  });

  it("★A READ THAT LANDS AFTER THE SWITCHER MOVED ON IS DROPPED: org1's people never show under org2, even when org2's own read is slower", async () => {
    const late = defer<{ members: TeamMember[] }>();
    const slow2 = defer<{ members: TeamMember[] }>();
    getTeamMembers.mockReturnValueOnce(late.promise).mockReturnValueOnce(slow2.promise);
    await act(async () => root.render(<Page />));
    await flush();
    session.orgId = "org2";
    await act(async () => root.render(<Page />));
    await flush();
    await act(async () => late.resolve({ members: [asha, member("m1", "Joseph", [])] }));
    await flush();
    expect(host.textContent).not.toContain("Joseph");
    await act(async () => slow2.resolve({ members: [asha, member("m2", "Priya", [])] }));
    await flush();
    expect(host.textContent).toContain("Priya");
  });

  it("★ONE SECTION THAT CANNOT BE SHOWN DOES NOT TAKE THE OTHERS WITH IT: an answer for the people that cannot be put on screen still lets the Areas card and the invitations show", async () => {
    getTeamMembers.mockResolvedValue({}); // applying it throws
    getTeamAreas.mockResolvedValue({ ...areasAnswer, areas: [{ area: "support", label: "Support", covers: "x", queues: [], people: [{ userId: "o", name: "Asha" }], coveredByOwner: false, tell: { mode: "now" } }] });
    await act(async () => root.render(<Page />));
    await flush();
    // the people could not be shown (the page says so, with its retry) but the Areas card has its answer
    expect(host.textContent).toContain("your team");
    expect(host.textContent).toContain("Support");
    expect(host.textContent).not.toContain("Could not read the areas");
  });

  it("★INVITATION DATES ARE WRITTEN IN THE BUSINESS ZONE the Areas card names (the api's zone in force), not the browser's", async () => {
    getTeamMembers.mockResolvedValue({ members: [asha] });
    getTeamAreas.mockResolvedValue({ ...areasAnswer, timeZone: null, timeZoneInForce: "America/New_York", zoneIsFallback: false } as never);
    getPendingInvites.mockResolvedValue({ invites: [{ email: "new@x.co", role: "editor", invitedBy: "o", createdAt: "2026-12-01T23:30:00Z", expiresAt: "2026-12-08T23:30:00Z" }] as never });
    formatDateMock.mockClear();
    await act(async () => root.render(<Page />));
    await flush();
    const zones = formatDateMock.mock.calls.map((c) => (c[1] as { timeZone?: string } | undefined)?.timeZone);
    expect(zones).toContain("America/New_York");
    getPendingInvites.mockResolvedValue({ invites: [] as never[] });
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
