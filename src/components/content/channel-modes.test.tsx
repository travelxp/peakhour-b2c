// @vitest-environment jsdom
/**
 * Per-channel automatic writing: one row per channel with Off / Ask me first / Post by itself, the meaning of the chosen one (naming Needs your OK and Calendar, never "this page"), every option
 * closed to anyone who is not an owner or admin, Post by itself asking first, one busy flag shared with the host's own saves, the visible name matching the control's accessible name, and a
 * refusal said in the api's words. Names are on every control.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { CHANNEL_COPY, CHANNEL_MODE_OPTIONS, type AutoWriteChannelRow, type AutoWriteInput, type AutoWriteStatus } from "@/lib/auto-write";
import { ChannelModes, ChannelModesView } from "./channel-modes";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row = (over: Partial<AutoWriteChannelRow> = {}): AutoWriteChannelRow => ({ channel: "instagram", name: "Instagram", connected: true, mode: "ask", canSelf: true, ...over });
const status = (channels: AutoWriteChannelRow[], over: Partial<AutoWriteStatus> = {}) => ({ channels, ...over }) as AutoWriteStatus;

let root: Root;
let host: HTMLElement;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

async function mount(s: AutoWriteStatus, opts: { canChange?: boolean; busy?: boolean; save?: (i: AutoWriteInput) => Promise<unknown> } = {}) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const save = opts.save ?? vi.fn(async () => ({}));
  await act(async () => {
    root.render(<ChannelModes status={s} canChange={opts.canChange ?? true} busy={opts.busy ?? false} save={save} />);
  });
  return save as ReturnType<typeof vi.fn>;
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === label || b.textContent === label) as HTMLButtonElement | undefined;
const click = async (el: Element | undefined) => {
  await act(async () => { el?.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle();
};

describe("channel modes", () => {
  it("renders nothing when the api sent no channels", async () => {
    await mount(status([]));
    expect(host.querySelector("[data-testid=channel-modes]")).toBeNull();
  });

  it("names the group and each control, with three choices per channel and the meaning of the chosen one", async () => {
    await mount(status([row(), row({ channel: "facebook", name: "Facebook", mode: "off" })]));
    expect(host.querySelector("[aria-label='Automatic writing for Instagram']")).not.toBeNull();
    for (const l of ["Off for Instagram", "Ask me first for Instagram", "Post by itself for Instagram", "Off for Facebook"]) expect(button(l), l).toBeDefined();
    expect(host.textContent).toContain("What Peakhour writes waits in Needs your OK. Nothing goes out without your OK.");
    expect(host.textContent).toContain("Peakhour writes nothing for this channel by itself.");
  });

  it("the meanings name the page they are about, so they read right on Settings and on Content (never 'this page' or 'here')", () => {
    for (const o of CHANNEL_MODE_OPTIONS) {
      expect(o.meaning, o.key).not.toMatch(/\bthis page\b|\bhere\b/i);
    }
    expect(CHANNEL_MODE_OPTIONS.find((o) => o.key === "ask")!.meaning).toContain("waits in Needs your OK");
    expect(CHANNEL_MODE_OPTIONS.find((o) => o.key === "self")!.meaning).toContain("never shows in Needs your OK");
  });

  it("shows the api's channel name as the visible name, matching the control's accessible name", async () => {
    await mount(status([row({ channel: "x", name: "X (Twitter)" })]));
    const li = host.querySelector("[data-testid=channel-mode-x]")!;
    expect(li.querySelector("[data-slot=channel-logo]")?.textContent).toBe("X (Twitter)");
    expect(li.querySelector("[aria-label='Automatic writing for X (Twitter)']")).not.toBeNull();
  });

  it("Off saves at once with only that channel", async () => {
    const save = await mount(status([row()]));
    await click(button("Off for Instagram"));
    expect(save).toHaveBeenCalledWith({ channels: { instagram: "off" } });
  });

  it("Post by itself asks first, and saves only after Yes", async () => {
    const save = await mount(status([row()]));
    await click(button("Post by itself for Instagram"));
    expect(save).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(CHANNEL_COPY.confirmTitle);
    await click(button(CHANNEL_COPY.confirmYes));
    expect(save).toHaveBeenCalledWith({ channels: { instagram: "self" } });
  });

  it("keeping Ask me first sends nothing", async () => {
    const save = await mount(status([row()]));
    await click(button("Post by itself for Instagram"));
    await click(button(CHANNEL_COPY.confirmKeep));
    expect(save).not.toHaveBeenCalled();
  });

  it("as a member (canChange false) EVERY option is disabled, with the reason said, and nothing can be sent", async () => {
    const save = await mount(status([row({ canSelf: false })]), { canChange: false });
    for (const l of ["Off for Instagram", "Ask me first for Instagram", "Post by itself for Instagram"]) expect(button(l)!.disabled, l).toBe(true);
    expect(host.textContent).toContain(CHANNEL_COPY.ownersOnly);
    await click(button("Off for Instagram"));
    expect(save).not.toHaveBeenCalled();
  });

  it("the api saying canChange false closes it too, even when the host thinks it may", async () => {
    await mount(status([row()], { canChange: false }), { canChange: true });
    expect(button("Off for Instagram")!.disabled).toBe(true);
  });

  it("an owner or admin whose row says canSelf false still cannot choose Post by itself, but can choose Off and Ask me first", async () => {
    await mount(status([row({ canSelf: false })]));
    expect(button("Post by itself for Instagram")!.disabled).toBe(true);
    expect(button("Off for Instagram")!.disabled).toBe(false);
  });

  it("the host's own save is running (its busy flag): every control waits, so two PUTs are never in flight", async () => {
    await mount(status([row()]), { busy: true });
    for (const l of ["Off for Instagram", "Ask me first for Instagram", "Post by itself for Instagram"]) expect(button(l)!.disabled, l).toBe(true);
  });

  it("while its own save is running the controls wait, and they open again afterwards", async () => {
    let finish: () => void = () => undefined;
    const save = vi.fn(() => new Promise<void>((r) => { finish = r; }));
    await mount(status([row()]), { save });
    await click(button("Off for Instagram"));
    expect(button("Ask me first for Instagram")!.disabled).toBe(true);
    await act(async () => { finish(); });
    await settle();
    expect(button("Ask me first for Instagram")!.disabled).toBe(false);
  });

  it("A3-13: a stopped login says Needs reconnecting, never Not connected", async () => {
    await mount(status([row({ connected: false, needsReconnect: true })]));
    expect(host.textContent).toContain(CHANNEL_COPY.needsReconnect);
    expect(host.textContent).not.toContain(CHANNEL_COPY.notConnected);
  });

  it("says a channel that is not connected is saved for later, and a connection that could not be read as unknown", async () => {
    await mount(status([row({ connected: false }), row({ channel: "facebook", name: "Facebook", connected: false, connectionUnknown: true })]));
    expect(host.textContent).toContain(CHANNEL_COPY.notConnected);
    expect(host.textContent).toContain(CHANNEL_COPY.connectionUnknown);
    // the unknown one is not also called "not connected"
    expect(host.querySelector("[data-testid=channel-mode-facebook]")!.textContent).not.toContain(CHANNEL_COPY.notConnected);
  });

  it("says when every connected channel is Off", async () => {
    await mount(status([row({ mode: "off" })], { allChannelsOff: true }));
    expect(host.querySelector("[data-testid=channel-modes-all-off]")?.textContent).toBe(CHANNEL_COPY.allOff);
  });

  it("says a refusal in the api's words", async () => {
    const save = vi.fn(async () => { throw Object.assign(new Error("Only an owner or admin can change that."), { code: "OWNER_OR_ADMIN" }); });
    await mount(status([row()]), { save });
    await click(button("Off for Instagram"));
    expect(host.querySelector("[role=alert]")?.textContent).toBe("Only an owner or admin can change that.");
  });

  it("the pure view disables every control while busy", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root.render(<ChannelModesView channels={[row()]} allChannelsOff={false} busy canChange error={null} confirming={null} onChoose={() => {}} onConfirm={() => {}} onCancel={() => {}} />);
    });
    expect(button("Off for Instagram")!.disabled).toBe(true);
  });
});
