// @vitest-environment jsdom
/**
 * C1: the Inbox chat screens on ui-sdk. Every control is named, an agent can find and drive it, Send needs a person, and the composer
 * keeps its rules (24-hour window, templates outside it, viewers read only, drafts are never sent on their own).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createAgent } from "@ui-sdk/react/agent";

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
const { ConversationList } = await import("./conversation-list");
const { DeskControlsView } = await import("./desk-controls");
const { ThreadStatusSelect } = await import("./thread-status-select");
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

async function mount(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root!.render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
  });
}

const THREAD = "whatsapp:pn1:919812345678";
const OPEN_UNTIL = () => new Date(Date.now() + 5 * 3600_000).toISOString();
const composer = (over: Partial<React.ComponentProps<typeof WaComposer>> = {}) => (
  <WaComposer threadId={THREAD} status="active" role="editor" endsAt={OPEN_UNTIL()} replyingAs="Replying as +91 11111" store={over.store ?? createComposerStore()} customerName="Lakshmi R." {...over} />
);
const names = (agent: ReturnType<typeof createAgent>) => agent.snapshot().filter((e) => !e.offPage && e.component !== "more").map((e) => e.label);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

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
    expect(document.querySelector("[data-agent-confirm]")?.getAttribute("data-agent-confirm")).toBe("Sends this reply to Lakshmi R.");
    act(() => root?.unmount());
    root = createRoot(host!);
    await act(async () => root!.render(<QueryClientProvider client={new QueryClient()}>{composer({ customerName: null })}</QueryClientProvider>));
    const text = document.querySelector("[data-agent-confirm]")!.getAttribute("data-agent-confirm")!;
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

  it("Draft a reply shows an editable draft, Use in reply puts it in the box, and nothing is sent", async () => {
    h.suggest.mockImplementation((_v: unknown, o: { onSuccess: (r: unknown) => void }) => o.onSuccess({ reply: "Yes, it is eggless.", rationale: "From the product page." }));
    const store = createComposerStore();
    const agent = createAgent();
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

  it("Discard draft throws the draft away", async () => {
    h.suggest.mockImplementation((_v: unknown, o: { onSuccess: (r: unknown) => void }) => o.onSuccess({ reply: "Draft", rationale: "r" }));
    const agent = createAgent();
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
    await act(async () => (opt as HTMLElement).click());
    await settle();
    expect(document.body.textContent).toContain("Hi {{1}}, your order shipped.");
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
    const agent = createAgent();
    await mount(view({ onAssign }));
    expect(names(agent)).toContain("Assign this conversation");
    const res = await agent.act({ steps: [{ ref: "Assign this conversation", action: "press", args: ["Bo Diddley"] }] });
    expect(res.ok, res.error?.message).toBe(true);
    expect(onAssign).toHaveBeenCalledWith("u2");
  });
  it("a viewer sees who has it and no assign control", async () => {
    const agent = createAgent();
    await mount(view({ canWork: false, assignee: { userId: "u2", name: "Bo Diddley" } }));
    expect(names(agent)).not.toContain("Assign this conversation");
  });
  it("the status Select reports a change to Done, and not a re-pick of the current state", async () => {
    const onChange = vi.fn();
    const agent = createAgent();
    await mount(<ThreadStatusSelect isDone={false} pending={false} disabled={false} onChange={onChange} />);
    expect(names(agent)).toContain("Conversation status");
    const same = await agent.act({ steps: [{ ref: "Conversation status", action: "setValue", args: ["Open"] }] });
    expect(onChange).not.toHaveBeenCalled();
    void same;
    const res = await agent.act({ steps: [{ ref: "Conversation status", action: "setValue", args: ["Done"] }] });
    expect(res.ok, res.error?.message).toBe(true);
    expect(onChange).toHaveBeenCalledWith("done");
    // picking the server's own state back is not a write
    await agent.act({ steps: [{ ref: "Conversation status", action: "setValue", args: ["Open"] }] });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
