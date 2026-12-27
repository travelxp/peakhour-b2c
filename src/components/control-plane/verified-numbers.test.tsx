// @vitest-environment jsdom
/** The pending row of "Verified numbers": when the code went out, and a visible Send again for an owner or admin. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({
  resend: { mutateAsync: vi.fn(async (_id: string) => ({})), isPending: false },
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/hooks/use-control-plane", () => ({
  useRegisterContact: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useResendCode: () => h.resend,
  useRevokeContact: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useVerifyContact: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Asia/Kolkata" }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ locale: "en-US" }) }));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("./preferences-dialog", () => ({ PreferencesDialog: () => null }));

const { VerifiedNumbers } = await import("./verified-numbers");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  // ★the clock is pinned: "code sent" names a date when the send was not today, so a real clock would make these tests depend on the day they run
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T06:00:00.000Z"));
  h.resend.mutateAsync.mockClear();
  h.toast.success.mockClear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  vi.useRealTimers();
  act(() => root.unmount());
  container.remove();
});

const member = { userId: "u2", email: "meera@x.test", name: "Meera", role: "editor", lastLoginAt: null, isOwner: false };
const pending = { id: "c1", waId: "919876543210", userId: "u2", status: "pending", verifiedAt: null, revokedAt: null, locale: null, register: null, quietHours: null, codeExpiresAt: "2026-12-02T06:05:00.000Z", codeSentAt: "2026-12-02T04:32:00.000Z" };
const mount = (isAdmin: boolean, contacts = [pending]) =>
  act(() => root.render(<VerifiedNumbers contacts={contacts as never} members={[member] as never} isAdmin={isAdmin} currentUserId="u1" />));
const sendAgain = () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Send again");

describe("a number waiting for its code", () => {
  it("says when the code was sent, in the business zone: the time alone when it went out today there", () => {
    mount(true);
    expect(container.textContent).toContain("code sent 10:02 am");
    expect(container.textContent).toContain("Waiting for code");
  });
  it("a code sent on an earlier day there says the date first", () => {
    mount(true, [{ ...pending, codeSentAt: "2026-12-01T04:32:00.000Z" } as never]);
    expect(container.textContent).toContain("code sent Dec 1, 10:02 am");
  });
  it("Send again waits per number: one number's code going out does not grey out another's button", async () => {
    let release: () => void = () => undefined;
    h.resend.mutateAsync.mockImplementationOnce(() => new Promise((res) => { release = () => res({}); }));
    mount(true, [pending, { ...pending, id: "c2", waId: "919800000000" }] as never);
    const buttons = () => [...container.querySelectorAll("button")].filter((b) => b.textContent === "Send again") as HTMLButtonElement[];
    await act(async () => { buttons()[0]!.click(); });
    expect(buttons()[0]!.disabled).toBe(true);
    expect(buttons()[1]!.disabled).toBe(false);
    await act(async () => { release(); });
    expect(buttons()[0]!.disabled).toBe(false);
  });
  it("an owner or admin sees a Send again button on the row (not only in a menu) and it resends that number's code", async () => {
    mount(true);
    await act(async () => { sendAgain()?.click(); });
    expect(h.resend.mutateAsync).toHaveBeenCalledWith("c1");
    expect(h.toast.success).toHaveBeenCalledWith("Code sent again.");
  });
  it("someone who is not an admin has no Send again", () => {
    mount(false);
    expect(sendAgain()).toBeUndefined();
  });
  it("a verified number has no Send again and no sent line", () => {
    mount(true, [{ ...pending, status: "verified", codeExpiresAt: null, codeSentAt: null, verifiedAt: "2026-12-02T05:00:00.000Z" } as never]);
    expect(sendAgain()).toBeUndefined();
    expect(container.textContent).not.toContain("code sent");
  });
});
