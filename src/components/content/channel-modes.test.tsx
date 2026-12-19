// @vitest-environment jsdom
/**
 * Per-channel automatic writing: one row per channel with Off / Ask me first / Post by itself, the meaning of the chosen one, Post by itself closed to anyone but an owner
 * or admin (with the reason said), a not-connected channel said, Post by itself asks first, and a refusal said in the api's words. Names are on every control.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CHANNEL_COPY, type AutoWriteChannelRow, type AutoWriteStatus } from "@/lib/auto-write";

const h = vi.hoisted(() => ({ put: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: vi.fn(), put: h.put }, API_BASE_URL: "https://api.example" }));

const { ChannelModes, ChannelModesView } = await import("./channel-modes");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row = (over: Partial<AutoWriteChannelRow> = {}): AutoWriteChannelRow => ({ channel: "instagram", name: "Instagram", connected: true, mode: "ask", canSelf: true, ...over });
const status = (channels: AutoWriteChannelRow[], over: Partial<AutoWriteStatus> = {}) => ({ channels, ...over }) as AutoWriteStatus;

let root: Root;
let host: HTMLElement;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  h.put.mockReset();
});

async function mount(s: AutoWriteStatus) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <ChannelModes status={s} />
      </QueryClientProvider>,
    );
  });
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
    expect(button("Ask me first for Instagram")!.getAttribute("aria-checked") ?? button("Ask me first for Instagram")!.getAttribute("aria-pressed")).toBe("true");
    expect(host.textContent).toContain("What Peakhour writes waits on this page. Nothing goes out without your OK.");
    expect(host.textContent).toContain("Peakhour writes nothing for this channel by itself.");
  });

  it("Off saves at once with only that channel", async () => {
    h.put.mockResolvedValue({});
    await mount(status([row()]));
    await click(button("Off for Instagram"));
    expect(h.put).toHaveBeenCalledWith("/v1/content/auto-write", { channels: { instagram: "off" } });
  });

  it("Post by itself asks first, and saves only after Yes", async () => {
    h.put.mockResolvedValue({});
    await mount(status([row()]));
    await click(button("Post by itself for Instagram"));
    expect(h.put).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(CHANNEL_COPY.confirmTitle);
    await click(button(CHANNEL_COPY.confirmYes));
    expect(h.put).toHaveBeenCalledWith("/v1/content/auto-write", { channels: { instagram: "self" } });
  });

  it("keeping Ask me first sends nothing", async () => {
    await mount(status([row()]));
    await click(button("Post by itself for Instagram"));
    await click(button(CHANNEL_COPY.confirmKeep));
    expect(h.put).not.toHaveBeenCalled();
  });

  it("closes Post by itself to a non-admin and says why, but leaves Off and Ask me first", async () => {
    await mount(status([row({ canSelf: false })]));
    expect(button("Post by itself for Instagram")!.disabled).toBe(true);
    expect(button("Off for Instagram")!.disabled).toBe(false);
    expect(host.textContent).toContain(CHANNEL_COPY.ownersOnly);
  });

  it("says a channel that is not connected is saved for later", async () => {
    await mount(status([row({ connected: false })]));
    expect(host.textContent).toContain(CHANNEL_COPY.notConnected);
  });

  it("says when every connected channel is Off", async () => {
    await mount(status([row({ mode: "off" })], { allChannelsOff: true }));
    expect(host.querySelector("[data-testid=channel-modes-all-off]")?.textContent).toBe(CHANNEL_COPY.allOff);
  });

  it("says a refusal in the api's words", async () => {
    h.put.mockRejectedValue(Object.assign(new Error("Only an owner or admin can choose that."), { code: "OWNER_OR_ADMIN" }));
    await mount(status([row()]));
    await click(button("Off for Instagram"));
    expect(host.querySelector("[role=alert]")?.textContent).toBe("Only an owner or admin can choose that.");
  });

  it("the pure view disables every control while a save is running", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root.render(<ChannelModesView channels={[row()]} allChannelsOff={false} busy error={null} confirming={null} onChoose={() => {}} onConfirm={() => {}} onCancel={() => {}} />);
    });
    expect(button("Off for Instagram")!.disabled).toBe(true);
  });
});
