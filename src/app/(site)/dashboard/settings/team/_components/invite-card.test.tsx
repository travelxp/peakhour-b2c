// @vitest-environment jsdom
/**
 * Settings > Team, Invite someone: a Viewer is invited with no area (the api refuses one), and a sent invitation puts the form back to a Member.
 * REAL: the card and its role select. DOUBLED: the send.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { InviteCard } from "./invite-card";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
if (!Element.prototype.hasPointerCapture) Element.prototype.hasPointerCapture = () => false;
if (!Element.prototype.releasePointerCapture) Element.prototype.releasePointerCapture = () => {};
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};

let host: HTMLDivElement;
let root: Root;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const onInvite = vi.fn<(email: string, role: string, areas: string[]) => Promise<boolean>>(async () => true);

beforeEach(async () => {
  onInvite.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<InviteCard invites={[]} invitesFailed={false} onRetry={vi.fn()} onInvite={onInvite as never} onResend={vi.fn()} onRevoke={vi.fn()} resending={new Set()} formatDate={(d) => d} emailId="em" />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

const pickRole = async (name: string) => {
  const trigger = document.body.querySelector<HTMLElement>('[aria-label="Role"]')!;
  await act(async () => {
    trigger.focus();
    trigger.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }));
  });
  await flush();
  const option = [...document.body.querySelectorAll('[role="option"]')].find((o) => o.textContent === name)!;
  expect(option, `the ${name} option`).toBeTruthy();
  await act(async () => void option.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await flush();
};
const areaChip = (text: string) => [...host.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Area"] button')].find((b) => b.textContent === text)!;
const type = async (email: string) => {
  const input = host.querySelector<HTMLInputElement>('input[type="email"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, email);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const submit = async () => {
  await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  await flush();
};
const roleShown = () => document.body.querySelector('[aria-label="Role"]')!.textContent;

describe("InviteCard roles and areas", () => {
  it("★A VIEWER IS OFFERED NO AREA: choosing Viewer clears the picks, turns the chips off, and the invite is sent with none", async () => {
    await act(async () => areaChip("Support").click());
    expect(areaChip("Support").getAttribute("aria-pressed")).toBe("true");
    await pickRole("Viewer");
    expect(areaChip("Support").disabled).toBe(true);
    expect(areaChip("Support").getAttribute("aria-pressed")).toBe("false");
    expect(host.textContent).toContain("A Viewer looks and changes nothing, so holds no area.");
    await type("v@x.co");
    await submit();
    expect(onInvite).toHaveBeenCalledWith("v@x.co", "viewer", []);
  });
  it("★A SENT INVITATION PUTS THE ROLE BACK TO MEMBER: the next one does not go out as an Admin by accident", async () => {
    await pickRole("Admin");
    expect(roleShown()).toContain("Admin");
    await type("a@x.co");
    await submit();
    expect(onInvite).toHaveBeenCalledWith("a@x.co", "admin", []);
    expect(roleShown()).toContain("Member");
  });
  it("a failed send keeps the form as it was", async () => {
    onInvite.mockResolvedValueOnce(false);
    await pickRole("Admin");
    await type("a@x.co");
    await submit();
    expect(roleShown()).toContain("Admin");
  });
});

describe("InviteCard resending", () => {
  it("★TWO INVITATIONS BEING SENT AGAIN AT ONCE ARE BOTH SHOWN SENDING: the set holds every email, one finishing never clears the other", async () => {
    const inv = (email: string) => ({ email, role: "editor", areas: [], createdAt: "2026-12-01T00:00:00Z", expiresAt: "2026-12-08T00:00:00Z" }) as never;
    const render = (resending: ReadonlySet<string>) => act(async () => root.render(<InviteCard invites={[inv("a@x.co"), inv("b@x.co")]} invitesFailed={false} onRetry={vi.fn()} onInvite={onInvite as never} onResend={vi.fn()} onRevoke={vi.fn()} resending={resending} formatDate={(d) => String(d)} emailId="em" />));
    const sending = () => [...host.querySelectorAll("button")].filter((b) => b.textContent?.includes("Sending…")).length;
    await render(new Set(["a@x.co", "b@x.co"]));
    expect(sending()).toBe(2);
    await render(new Set(["b@x.co"]));
    expect(sending()).toBe(1);
  });
});
