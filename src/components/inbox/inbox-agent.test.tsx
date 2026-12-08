// @vitest-environment jsdom
/**
 * C1: the Inbox chat screens on ui-sdk. Every control is named, an agent can find and drive it, Send needs a person, and the composer
 * keeps its rules (24-hour window, templates outside it, viewers read only, drafts are never sent on their own).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createAgent } from "@ui-sdk/react/agent";
import { planAgentAllow } from "@/lib/agent-allow";
import { readFileSync } from "node:fs";
import { join } from "node:path";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;

const h = vi.hoisted(() => ({
  mutateAsync: vi.fn(async () => ({ ok: true })),
  suggest: vi.fn(),
  templates: [] as unknown[],
  markUsed: vi.fn(async () => ({})),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/hooks/use-wa-conversations", () => ({
  useInboxPrices: () => ({ data: { suggestReply: 12 }, isSuccess: true }),
  useSuggestReply: () => ({ isPending: false, mutate: h.suggest }),
  useWaReply: () => ({ mutateAsync: h.mutateAsync }),
  useWaStudioTemplates: () => ({ data: { templates: h.templates }, isLoading: false, isError: false, isSuccess: true, isFetching: false, refetch: vi.fn(), status: "success", fetchStatus: "idle" }),
}));
vi.mock("@/hooks/use-inbox-desk", () => ({ useChatAssistant: () => "replies" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("@/components/inbox/wa-rich-send", () => ({ WaRichSend: () => null }));
vi.mock("@/lib/api/saved-replies", () => ({
  savedRepliesApi: {
    list: async () => ({ replies: [{ id: "r1", title: "Bulk price", body: "Our bulk tier sheet is attached." }, { id: "r2", title: "Shipping", body: "We ship in 2 days." }], truncated: false }),
    markUsed: h.markUsed,
  },
}));

const { WaComposer } = await import("./wa-composer");
const { ConversationList, ListShortcutHint, useListShortcuts } = await import("./conversation-list");
const { DeskControlsView } = await import("./desk-controls");
const { ThreadStatusSelect } = await import("./thread-status-select");
const { ThreadHeader } = await import("./thread-header");
const { createComposerStore } = await import("@/lib/wa-inbox-reply");

beforeAll(() => {
  HTMLElement.prototype.showPopover = function () {};
  HTMLElement.prototype.hidePopover = function () {};
  Element.prototype.getAnimations = () => [];
  Element.prototype.scrollIntoView = function () {};
  Element.prototype.checkVisibility = () => true;
  Element.prototype.getClientRects = () => [] as unknown as DOMRectList;
  document.elementFromPoint = () => null;
  document.elementsFromPoint = () => [];
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  document.head.append(Object.assign(document.createElement("style"), { textContent: "[popover] { display: block !important }" }));
});

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = null;
  vi.clearAllMocks();
  h.templates = [];
});

async function mount(node: React.ReactNode, { settled = true, sync = false }: { settled?: boolean; sync?: boolean } = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // sync: no turn passes, so nothing on demand can have arrived when the caller's next line runs
  if (sync) act(() => root!.render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>));
  else
    await act(async () => {
      root!.render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
    });
  if (settled) await loaded();
}
/** The parts that load on demand (bundle budget) are in: every stand-in is gone. */
async function loaded() {
  // a condition wait, not a fixed one: React only renders the arrived code when act lets it, so each turn gives it a turn
  for (let i = 0; i < 200 && document.querySelector('[data-loading="true"]'); i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
  expect(document.querySelectorAll('[data-loading="true"]')).toHaveLength(0);
}

const THREAD = "whatsapp:pn1:919812345678";
const OPEN_UNTIL = () => new Date(Date.now() + 5 * 3600_000).toISOString();
const composer = (over: Partial<React.ComponentProps<typeof WaComposer>> = {}) => (
  <WaComposer threadId={THREAD} status="active" role="editor" endsAt={OPEN_UNTIL()} replyingAs="Replying as +91 11111" store={over.store ?? createComposerStore()} customerName="Lakshmi R." {...over} />
);
const names = (agent: ReturnType<typeof createAgent>) => agent.snapshot().filter((e) => !e.offPage && e.component !== "more").map((e) => e.label);
function ShortcutProbe() {
  useListShortcuts({ keys: ["a"], selected: "a", onSelect: () => {}, enabled: true });
  return null;
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

describe("parts that load on demand", () => {
  it("the reply box takes typing before the menu code arrives, keeps the text, and keeps the focus", async () => {
    const store = createComposerStore();
    // sync acts until the caret is placed: no turn passes, so a cached module cannot swap the stand-in out from under the typing
    await mount(composer({ store }), { settled: false, sync: true });
    const fallback = document.querySelector<HTMLTextAreaElement>('textarea[data-loading="true"]')!;
    expect(fallback, "a stand-in textarea shows at once").toBeTruthy();
    expect(fallback.disabled).toBe(false);
    expect(fallback.getAttribute("aria-label")).toBe("Reply to the shopper");
    act(() => {
      fallback.focus();
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      set.call(fallback, "hello there");
      fallback.dispatchEvent(new Event("input", { bubbles: true }));
      fallback.setSelectionRange(3, 3);
    });
    expect(fallback.isConnected, "the caret was placed in the stand-in").toBe(true);
    expect(store.get(THREAD).text).toBe("hello there");
    await loaded();
    const real = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Reply to the shopper"]')!;
    expect(real.value).toBe("hello there");
    expect(document.activeElement).toBe(real);
    expect(real.selectionStart).toBe(3);
  });
  it("E and A pressed before the Select and the Menu load open them once they arrive, and change nothing", async () => {
    const onChange = vi.fn();
    const onAssign = vi.fn();
    await mount(
      <>
        <ShortcutProbe />
        <ThreadHeader
          title="Asha"
          channel="whatsapp"
          status="active"
          needsYou={false}
          held={null}
          onBack={() => {}}
          hold={{ available: false, label: "", start: () => {} }}
          canExport={false}
          exporting={false}
          onExport={() => {}}
          handover={null}
          done={{ label: "Done", kind: "done", pending: false, disabled: false, onClick: onChange }}
        />
        <DeskControlsView canWork canCreateTag={false} assignee={null} me="u1" team={[{ userId: "u2", name: "Asha", role: "editor" }]} tags={[]} tagIds={[]} busy={false} onAssign={onAssign} onToggleTag={() => {}} onCreateTag={async () => null} />
      </>,
      { settled: false, sync: true },
    );
    const status = document.querySelector<HTMLElement>("[aria-label='Conversation status']")!;
    const assign = document.querySelector<HTMLElement>("[aria-label='Assign this conversation']")!;
    expect(status.getAttribute("role")).toBe("combobox");
    expect(status.getAttribute("aria-haspopup")).toBe("listbox");
    expect(status.getAttribute("aria-expanded")).toBe("false");
    expect(assign.getAttribute("aria-haspopup")).toBe("menu");
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "e", bubbles: true }));
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    });
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(assign.getAttribute("aria-busy")).toBe("true");
    await loaded();
    await settle();
    expect(document.querySelector("[aria-label='Conversation status']")!.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector("[aria-label='Assign this conversation']")!.getAttribute("aria-expanded")).toBe("true");
    expect(onChange).not.toHaveBeenCalled();
    expect(onAssign).not.toHaveBeenCalled();
  });
});

describe("conversation list", () => {
  const rows = [
    { threadId: "whatsapp:pn1:1", title: "Lakshmi R." },
    { threadId: "whatsapp:pn1:2", title: "Arjun Das" },
  ];
  it("is a named listbox an agent can read and drive, and choosing a row opens it", async () => {
    const agent = createAgent();
    const onSelect = vi.fn();
    await mount(<ConversationList rows={rows} selected={null} onSelect={onSelect} renderRow={(r) => <span>{r.title}</span>} />);
    const entries = agent.snapshot().filter((e) => !e.offPage);
    for (const e of entries) expect(e.label, `${e.component} has no name`).toBeTruthy();
    expect(names(agent)).toContain("Conversations");
    const res = await agent.act({ steps: [{ ref: "Conversations", action: "setValue", args: ["whatsapp:pn1:2"] }] });
    expect(res.ok, res.error?.message).toBe(true);
    expect(onSelect).toHaveBeenCalledWith("whatsapp:pn1:2");
  });
  it("draws at most the cap, then offers the rest, and always draws the open row", async () => {
    const many = Array.from({ length: 130 }, (_, i) => ({ threadId: `whatsapp:pn1:${i}`, title: `Person ${i}` }));
    await mount(<ConversationList rows={many} selected={null} onSelect={() => {}} renderRow={(r) => <span>{r.title}</span>} />);
    expect(document.querySelectorAll("[role=option]")).toHaveLength(100);
    const more = [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Show 30 more"))!;
    await act(async () => more.click());
    expect(document.querySelectorAll("[role=option]")).toHaveLength(130);
    act(() => root?.unmount());
    root = createRoot(host!);
    await act(async () => root!.render(<ConversationList rows={many} selected="whatsapp:pn1:120" onSelect={() => {}} renderRow={(r) => <span>{r.title}</span>} />));
    expect(document.querySelectorAll("[role=option]")).toHaveLength(121);
  });

  it("renders nothing for no rows, and marks an unread row", async () => {
    await mount(<ConversationList rows={[]} selected={null} onSelect={() => {}} renderRow={() => null} />);
    expect(document.querySelector("[role=listbox]")).toBeNull();
    act(() => root?.unmount());
    root = createRoot(host!);
    await act(async () => root!.render(<ConversationList rows={rows} selected={null} onSelect={() => {}} renderRow={(r) => <span>{r.title}</span>} isUnread={(r) => r.title === "Arjun Das"} />));
    expect(document.querySelectorAll("[data-unread]")).toHaveLength(1);
  });
});

describe("composer inside the 24-hour window", () => {
  it("every control is named, and an agent can write and send, but Send needs a person", async () => {
    let approve = false;
    const agent = createAgent({ allow: (step) => !step.confirm || approve });
    const store = createComposerStore();
    await mount(composer({ store }));
    for (const e of agent.snapshot().filter((x) => !x.offPage && x.component !== "more")) expect(e.label, `${e.component} ${e.ref} has no name`).toBeTruthy();
    expect(names(agent)).toEqual(expect.arrayContaining(["Reply to the shopper", "Send"]));

    await act(async () => document.querySelector<HTMLTextAreaElement>("textarea[aria-label='Reply to the shopper']")!.focus());
    const w = await agent.act({ steps: [{ ref: "Reply to the shopper", action: "insert", args: ["Hello Lakshmi"] }] });
    expect(w.ok, w.error?.message).toBe(true);
    await settle();
    expect(store.get(THREAD).text).toBe("Hello Lakshmi");

    const send = { steps: [{ ref: "Send", action: "press" }] };
    const refused = await agent.act(send);
    expect(refused.ok).toBe(false);
    expect(h.mutateAsync).not.toHaveBeenCalled();
    approve = true;
    const ok = await agent.act(send);
    expect(ok.ok, ok.error?.message).toBe(true);
    expect(h.mutateAsync).toHaveBeenCalledTimes(1);
    expect((h.mutateAsync.mock.calls[0] as unknown as [{ payload: unknown }])[0].payload).toEqual({ kind: "text", text: "Hello Lakshmi" });
  });

  it("Send says who it goes to, with a masked number when there is no name", async () => {
    await mount(composer());
    expect(document.querySelector("[data-agent-confirm^='Sends this reply']")?.getAttribute("data-agent-confirm")).toBe("Sends this reply to Lakshmi R.: \"\"");
    act(() => root?.unmount());
    root = createRoot(host!);
    await act(async () => root!.render(<QueryClientProvider client={new QueryClient()}>{composer({ customerName: null })}</QueryClientProvider>));
    const text = document.querySelector("[data-agent-confirm^='Sends this reply']")!.getAttribute("data-agent-confirm")!;
    expect(text).toContain("678");
    expect(text).not.toContain("919812345678");
  });

  it("an empty reply cannot be sent", async () => {
    await mount(composer());
    const send = [...document.querySelectorAll("button")].find((b) => b.textContent === "Send")!;
    expect(send.disabled).toBe(true);
  });

  it("typing / lists the saved replies, and choosing one fills the box without sending", async () => {
    const store = createComposerStore();
    await mount(composer({ store }));
    const box = document.querySelector<HTMLTextAreaElement>("textarea[aria-label='Reply to the shopper']")!;
    await act(async () => {
      box.focus();
    });
    await settle();
    // jsdom cannot type a "/" the way a browser does, so the agent opens the menu over a typed "/"
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, "/");
      box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "/" }));
    });
    await createAgent().act({ steps: [{ ref: "Reply to the shopper", action: "setOpen", args: [true] }] });
    await settle();
    const option = [...document.querySelectorAll("[role=option]")].find((o) => o.textContent?.includes("Bulk price"));
    expect(option, "the saved reply is listed").toBeTruthy();
    await act(async () => {
      (option as HTMLElement).click();
    });
    await settle();
    expect(store.get(THREAD).text).toContain("Our bulk tier sheet is attached.");
    expect(store.get(THREAD).text).not.toContain("/");
    expect(h.mutateAsync).not.toHaveBeenCalled();
  });

  it("a / after other words opens the menu and only the /word is replaced", async () => {
    const store = createComposerStore();
    store.update(THREAD, { text: "Hi Priya, /bulk" });
    await mount(composer({ store }));
    const box = document.querySelector<HTMLTextAreaElement>("textarea[aria-label='Reply to the shopper']")!;
    await act(async () => box.focus());
    await settle();
    box.setSelectionRange(box.value.length, box.value.length);
    await act(async () => {
      box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "k" }));
    });
    await createAgent().act({ steps: [{ ref: "Reply to the shopper", action: "setOpen", args: [true] }] });
    await settle();
    const option = [...document.querySelectorAll("[role=option]")].find((o) => o.textContent?.includes("Bulk price"));
    expect(option).toBeTruthy();
    await act(async () => (option as HTMLElement).click());
    await settle();
    expect(store.get(THREAD).text).toBe("Hi Priya, Our bulk tier sheet is attached.");
  });

  it("a saved reply that would pass the channel's limit is refused and the typed /word stays", async () => {
    const store = createComposerStore();
    store.update(THREAD, { text: "x".repeat(4090) + " /bulk" });
    await mount(composer({ store }));
    const box = document.querySelector<HTMLTextAreaElement>("textarea[aria-label='Reply to the shopper']")!;
    await act(async () => box.focus());
    await settle();
    box.setSelectionRange(box.value.length, box.value.length);
    await act(async () => {
      box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "k" }));
    });
    await createAgent().act({ steps: [{ ref: "Reply to the shopper", action: "setOpen", args: [true] }] });
    await settle();
    const option = [...document.querySelectorAll("[role=option]")].find((o) => o.textContent?.includes("Bulk price"));
    await act(async () => (option as HTMLElement).click());
    await settle();
    expect(store.get(THREAD).text.endsWith("/bulk")).toBe(true);
    expect(store.get(THREAD).text).not.toContain("bulk tier");
  });

  it("Draft a reply shows an editable draft, Use in reply puts it in the box, and nothing is sent", async () => {
    h.suggest.mockImplementation((_v: unknown, o: { onSuccess: (r: unknown) => void }) => o.onSuccess({ reply: "Yes, it is eggless.", rationale: "From the product page." }));
    const store = createComposerStore();
    const agent = createAgent({ allow: () => true });
    await mount(composer({ store }));
    expect(names(agent)).toContain("Suggest a reply · 12 Peaks");
    await agent.act({ steps: [{ ref: "Suggest a reply · 12 Peaks", action: "press" }] });
    await settle();
    expect(names(agent)).toContain("Draft reply text");
    await agent.act({ steps: [{ ref: "Draft reply text", action: "setValue", args: ["Yes, it is eggless. Happy to help."] }] });
    const use = await agent.act({ steps: [{ ref: "Use in reply", action: "press" }] });
    expect(use.ok, use.error?.message).toBe(true);
    expect(store.get(THREAD).text).toBe("Yes, it is eggless. Happy to help.");
    expect(h.mutateAsync).not.toHaveBeenCalled();
  });

  it("Suggest a reply spends Peaks, so a fail-closed bridge refuses it with no person and it is not pressed", async () => {
    const agent = createAgent({ allow: planAgentAllow() });
    await mount(composer());
    expect(document.querySelector("[data-agent-confirm^='Drafts a reply']")).toBeTruthy();
    const r = await agent.act({ steps: [{ ref: "Suggest a reply · 12 Peaks", action: "press" }] });
    expect(r.ok).toBe(false);
    expect(h.suggest).not.toHaveBeenCalled();
  });

  it("Discard draft throws the draft away", async () => {
    h.suggest.mockImplementation((_v: unknown, o: { onSuccess: (r: unknown) => void }) => o.onSuccess({ reply: "Draft", rationale: "r" }));
    const agent = createAgent({ allow: () => true });
    const store = createComposerStore();
    await mount(composer({ store }));
    await agent.act({ steps: [{ ref: "Suggest a reply · 12 Peaks", action: "press" }] });
    await settle();
    await agent.act({ steps: [{ ref: "Discard draft", action: "press" }] });
    expect(names(agent)).not.toContain("Draft reply text");
    expect(store.get(THREAD).text).toBe("");
  });
});

describe("composer outside the window, and for a viewer", () => {
  const closed = () => new Date(Date.now() - 3600_000).toISOString();
  const tpl = { _id: "t1", name: "order_update", language: "en", category: "UTILITY", status: "approved", components: { body: { text: "Hi {{1}}, your order shipped." } } };

  it("a closed window offers the template picker Dialog and no free text", async () => {
    h.templates = [tpl];
    const agent = createAgent();
    await mount(composer({ endsAt: closed() }));
    expect(document.querySelector("textarea")).toBeNull();
    expect(names(agent)).toContain("Approved template");
    await agent.act({ steps: [{ ref: "Approved template", action: "press" }] });
    await settle();
    const opt = [...document.querySelectorAll("[role=option]")].find((o) => o.textContent?.includes("order_update"));
    expect(opt).toBeTruthy();
    expect(opt!.textContent).toContain("Meta charges your WhatsApp account for this message (Utility)");
    expect(opt!.textContent).not.toMatch(/Peaks/);
    await act(async () => (opt as HTMLElement).click());
    await settle();
    expect(document.body.textContent).toContain("Hi {{1}}, your order shipped.");
    expect(document.querySelector("[aria-label='Approved template: order_update · en']")).toBeTruthy();
    expect(document.querySelector("input[aria-label='Body value {{1}}']")).toBeTruthy();
  });

  it("Send template carries the confirmation, and a template is sent only after a person approves", async () => {
    h.templates = [tpl];
    let approve = false;
    const agent = createAgent({ allow: (s) => !s.confirm || approve });
    await mount(composer({ endsAt: closed() }));
    await agent.act({ steps: [{ ref: "Approved template", action: "press" }] });
    await settle();
    const opt = [...document.querySelectorAll("[role=option]")].find((o) => o.textContent?.includes("order_update"));
    await act(async () => (opt as HTMLElement).click());
    await settle();
    await agent.act({ steps: [{ ref: "Body value {{1}}", action: "setValue", args: ["Lakshmi"] }] });
    const refused = await agent.act({ steps: [{ ref: "Send template", action: "press" }] });
    expect(refused.ok).toBe(false);
    expect(h.mutateAsync).not.toHaveBeenCalled();
    approve = true;
    const ok = await agent.act({ steps: [{ ref: "Send template", action: "press" }] });
    expect(ok.ok, ok.error?.message).toBe(true);
    expect(h.mutateAsync).toHaveBeenCalledTimes(1);
  });

  it("a viewer gets the reason and no box and no Send", async () => {
    await mount(composer({ role: "viewer" }));
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.querySelector("[data-agent-confirm]")).toBeNull();
    expect(document.body.textContent).toContain("needs Editor access");
  });
});

describe("assign and status", () => {
  const team = [{ userId: "u2", name: "Bo Diddley", role: "admin" }];
  const view = (over: Partial<React.ComponentProps<typeof DeskControlsView>> = {}) => (
    <DeskControlsView canWork canCreateTag={false} assignee={null} me="u1" team={team} tags={[]} tagIds={[]} busy={false} onAssign={() => {}} onToggleTag={() => {}} onCreateTag={async () => null} {...over} />
  );
  it("an agent can open the assign Menu and choose a teammate", async () => {
    const onAssign = vi.fn();
    let approve = false;
    const agent = createAgent({ allow: (st) => !st.confirm || approve });
    await mount(view({ onAssign }));
    expect(names(agent)).toContain("Assign this conversation");
    const assign = { steps: [{ ref: "Assign this conversation", action: "press", args: ["Bo Diddley"] }] };
    expect((await agent.act(assign)).ok).toBe(false);
    expect(onAssign).not.toHaveBeenCalled();
    approve = true;
    const res = await agent.act(assign);
    expect(res.ok, res.error?.message).toBe(true);
    expect(onAssign).toHaveBeenCalledWith("u2");
  });
  it("a viewer sees who has it and no assign control", async () => {
    const agent = createAgent();
    await mount(view({ canWork: false, assignee: { userId: "u2", name: "Bo Diddley" } }));
    expect(names(agent)).not.toContain("Assign this conversation");
  });
  it("the status Select needs a person for Done, then reports the change", async () => {
    const onChange = vi.fn();
    let approve = false;
    let asked = "";
    const agent = createAgent({ allow: (st) => { if (st.confirm) asked = st.confirm; return !st.confirm || approve; } });
    await mount(<ThreadStatusSelect isDone={false} pending={false} disabled={false} confirm="Marks this chat done and hands it back to the assistant" onChange={onChange} />);
    expect(names(agent)).toContain("Conversation status");
    const done = { steps: [{ ref: "Conversation status", action: "setValue", args: ["Done"] }] };
    const refused = await agent.act(done);
    expect(refused.ok).toBe(false);
    expect(refused.error?.message ?? "").toMatch(/person|confirm/i);
    expect(onChange).not.toHaveBeenCalled();
    approve = true;
    const res = await agent.act(done);
    expect(res.ok, res.error?.message).toBe(true);
    expect(onChange).toHaveBeenCalledWith("done");
    expect(asked).toContain("Marks this chat done and hands it back to the assistant");
  });

  it("choosing Done never shows Open on the way: the value holds through the write and its re-reads", async () => {
    const seen: string[] = [];
    function Harness() {
      const [server, setServer] = useState(false);
      const [pending, setPending] = useState(false);
      return (
        <ThreadStatusSelect
          isDone={server}
          pending={pending}
          disabled={false}
          onChange={() => {
            setPending(true);
            setTimeout(() => {
              setServer(true);
              setPending(false);
            }, 30);
          }}
        />
      );
    }
    await mount(<Harness />);
    const value = () => document.querySelector("[data-slot=select-value]")!.textContent!;
    const sampler = setInterval(() => seen.push(value()), 2);
    seen.push(value());
    await createAgent({ allow: () => true }).act({ steps: [{ ref: "Conversation status", action: "setValue", args: ["Done"] }] });
    expect(value(), "Done shows at once, while the write and its re-reads are pending").toBe("Done");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 120));
    });
    clearInterval(sampler);
    expect(value()).toBe("Done");
    expect(seen.indexOf("Done")).toBeGreaterThan(-1);
    expect(seen.slice(seen.indexOf("Done"))).not.toContain("Open");
  });

  it("the chosen status holds while the write starts, runs and its re-reads land", async () => {
    const value = () => document.querySelector("[data-slot=select-value]")!.textContent!;
    const box: { set?: (p: { isDone: boolean; pending: boolean }) => void } = {};
    function Harness() {
      const [p, set] = useState({ isDone: false, pending: false });
      useEffect(() => {
        box.set = set;
      }, [set]);
      return <ThreadStatusSelect isDone={p.isDone} pending={p.pending} disabled={false} onChange={() => {}} />;
    }
    const render = (isDone: boolean, pending: boolean) => act(async () => box.set!({ isDone, pending }));
    await mount(<Harness />);
    await createAgent({ allow: () => true }).act({ steps: [{ ref: "Conversation status", action: "setValue", args: ["Done"] }] });
    expect(value()).toBe("Done");
    const sampled: string[] = [];
    await render(false, true);
    sampled.push(value());
    await render(true, true);
    sampled.push(value());
    await render(true, false);
    sampled.push(value());
    expect(sampled).toEqual(["Done", "Done", "Done"]);
  });

  it("a write that ends without the server changing puts the old status back", async () => {
    function Harness() {
      const [pending, setPending] = useState(false);
      return (
        <ThreadStatusSelect
          isDone={false}
          pending={pending}
          disabled={false}
          onChange={() => {
            setPending(true);
            setTimeout(() => setPending(false), 30);
          }}
        />
      );
    }
    await mount(<Harness />);
    await createAgent({ allow: () => true }).act({ steps: [{ ref: "Conversation status", action: "setValue", args: ["Done"] }] });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 120));
    });
    expect(document.querySelector("[data-slot=select-value]")!.textContent).toBe("Open");
  });
});

describe("masking", () => {
  it("a nameless contact is shown masked in the confirmation and the row title, never as a full number", async () => {
    const { rowOfWhatsApp } = await import("@/lib/inbox-view");
    const { maskedCustomerLabel } = await import("@/lib/inbox-customer");
    expect(maskedCustomerLabel(null, "whatsapp:pn1:919812345678")).toBe("•••••••••678");
    expect(maskedCustomerLabel("  ", "whatsapp:pn1:919812345678")).not.toContain("9198123");
    const row = rowOfWhatsApp({ threadId: "t", contactName: null, waId: "919812345678", channel: "whatsapp", status: "active", updatedAt: null, preview: "" } as never);
    expect(row.title).toBe("•••••••••678");
    await mount(<ConversationList rows={[row]} selected={null} onSelect={() => {}} renderRow={(r) => <span>{r.title}</span>} />);
    expect(JSON.stringify(createAgent().snapshot())).not.toContain("919812345678");
    expect(document.body.textContent).not.toContain("919812345678");
  });
  it("the customer's full phone is behind data-agent-secret", () => {
    const src = readFileSync(join(__dirname, "customer-panel.tsx"), "utf8");
    expect(src).toMatch(/data-agent-secret>\{d\.contact\.phone\}/);
  });
});

describe("list shortcuts", () => {
  const keys = ["a", "b", "c"];
  const w = window as unknown as { __status?: number; __assign?: number };
  function Probe({ onSelect, selected }: { onSelect: (k: string) => void; selected: string | null }) {
    useListShortcuts({ keys, selected, onSelect, enabled: true });
    return (
      <div>
        <input aria-label="Search" />
        <button aria-label="Conversation status" onClick={() => (w.__status = 1)}>s</button>
        <button aria-label="Assign this conversation" onClick={() => (w.__assign = 1)}>a</button>
      </div>
    );
  }
  const press = (key: string, target: Element = document.body, init: KeyboardEventInit = {}) =>
    act(() => {
      target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init }));
    });
  it("J and K step through the list, and E and A open the status and assign menus", async () => {
    const onSelect = vi.fn();
    w.__status = 0;
    w.__assign = 0;
    await mount(<Probe onSelect={onSelect} selected="a" />);
    press("j");
    expect(onSelect).toHaveBeenLastCalledWith("b");
    press("k");
    expect(onSelect).toHaveBeenCalledTimes(1);
    press("e");
    press("a");
    expect(w.__status).toBe(1);
    expect(w.__assign).toBe(1);
  });
  it("never fires while typing or with a modifier held", async () => {
    const onSelect = vi.fn();
    w.__status = 0;
    await mount(<Probe onSelect={onSelect} selected="a" />);
    press("j", document.querySelector("input")!);
    press("e", document.querySelector("input")!);
    press("j", document.body, { ctrlKey: true });
    expect(onSelect).not.toHaveBeenCalled();
    expect(w.__status).toBe(0);
  });
  it("the keys are listed in a visible hint", async () => {
    await mount(<ListShortcutHint />);
    expect(document.body.textContent).toContain("J K move");
    expect(document.body.textContent).toContain("E status");
    expect(document.body.textContent).toContain("A assign");
  });
});
