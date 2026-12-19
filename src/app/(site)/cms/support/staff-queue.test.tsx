// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** The staff queue on the CMS surface, opened as its real page with fakes of the staff routes in the SUPPORT contract. */
const h = vi.hoisted(() => ({
  search: "" as string,
  replace: vi.fn(),
  staff: {
    list: vi.fn(),
    detail: vi.fn(),
    staff: vi.fn(),
    take: vi.fn(),
    patch: vi.fn(),
    message: vi.fn(),
    done: vi.fn(),
    link: vi.fn(),
    setKnown: vi.fn(),
    analyze: vi.fn(),
    attachmentUrl: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.search), usePathname: () => "/cms/support", useRouter: () => ({ replace: h.replace, push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { _id: "u1", name: "Meera", email: "meera@peakhour.ai", preferences: null, cmsUser: true }, org: null, orgs: [] }) }));
vi.mock("@/lib/api/support", async (orig) => ({ ...(await orig<typeof import("@/lib/api/support")>()), staffSupportApi: h.staff }));

const { default: Page } = await import("./page");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
if (!Element.prototype.hasPointerCapture) Element.prototype.hasPointerCapture = () => false;
if (!Element.prototype.releasePointerCapture) Element.prototype.releasePointerCapture = () => {};
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};

const row = (o: Partial<Record<string, unknown>> = {}) => ({
  _id: "t1",
  ticketNumber: "0412",
  title: "Product pictures show grey boxes on the Stock page",
  category: "bug",
  module: "commerce",
  moduleLabel: "Commerce › Stock",
  status: "working",
  urgency: "high",
  urgencyReason: "Stops checking stock by eye · 2 other businesses reported it today",
  replyDueAt: "2026-12-19T12:00:00Z",
  overdue: false,
  waitingFor: 35 * 60_000,
  businessId: "b1",
  businessName: "Table Story · Kochi",
  createdByName: "Tara Sebastian",
  ...o,
});
const counts = { open: 4, mine: 1, waiting: 1, done: 2 };
const full = (o: Partial<Record<string, unknown>> = {}) => ({
  ...row(),
  description: "The product pictures on the Stock page show grey boxes since this morning.",
  createdAt: "2026-12-12T10:00:00Z",
  raiser: { name: "Tara Sebastian", role: "owner" },
  context: { pageLabel: "Commerce › Stock", url: "https://app.test/dashboard/commerce/stock", lastError: { message: "Couldn't load pictures", requestId: "7f3a-21c9" }, userAgent: "Chrome/131.0", viewport: "1440x900", timeZone: "Asia/Kolkata" },
  attachments: [],
  comments: [
    { _id: "c1", type: "note", internal: true, body: "Links from Shopify run out after a day", author: "peakhour", authorName: "Meera", createdAt: "2026-12-12T11:33:00Z" },
    { _id: "c2", type: "reply", body: "We can see it.", author: "peakhour", authorName: "Meera", createdAt: "2026-12-12T11:40:00Z" },
  ],
  aiAnalysis: { rootCauseHypothesis: "Shopify picture links run out and Stock keeps the old ones", suggestedActions: [{ action: "Refresh the links when the page opens" }] },
  duplicates: { count: 0, items: [] },
  similar: [],
  urgencySetBy: "peakhour",
  ...o,
});

let host: HTMLDivElement;
let root: Root;
const flush = async () => {
  for (let i = 0; i < 4; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
};
const text = () => document.body.textContent ?? "";
async function render() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={client}><Page /></QueryClientProvider>));
  await flush();
}
const btn = (label: string | RegExp) => [...document.body.querySelectorAll("button")].find((b) => (typeof label === "string" ? b.textContent?.trim() === label : label.test(b.textContent ?? "")));
const click = async (el: Element | null | undefined) => {
  expect(el, "element to click").toBeTruthy();
  await act(async () => void el!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await flush();
};
const setValue = async (el: HTMLInputElement | HTMLTextAreaElement, v: string) =>
  act(async () => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const box = (sel: string) => document.body.querySelector(sel) as HTMLTextAreaElement;

beforeEach(() => {
  h.search = "";
  Object.values(h.staff).forEach((f) => f.mockReset());
  h.replace.mockReset();
  h.staff.list.mockResolvedValue({ items: [row(), row({ _id: "t2", ticketNumber: "0414", title: "Can I post one reel twice?", category: "question", status: "waiting", urgency: "normal", overdue: true, waitingFor: 3 * 86_400_000, businessName: "Walk Club · Bengaluru" })], counts });
  h.staff.detail.mockResolvedValue(full());
  h.staff.staff.mockResolvedValue([{ _id: "s1", name: "Meera" }, { _id: "s2", name: "Vivek" }]);
  for (const k of ["take", "patch", "message", "done", "link", "setKnown", "analyze"] as const) h.staff[k].mockResolvedValue({});
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("the queue", () => {
  it("has four chips with counts, a search and a kind filter, and sorts as the api sent it", async () => {
    await render();
    const chips = [...host.querySelectorAll('[role="toolbar"] button')].map((b) => b.textContent);
    expect(chips.slice(0, 4)).toEqual(["Open4", "Mine1", "Waiting on customer1", "Done2", "More filters"].slice(0, 4));
    expect(host.querySelector('input[type="search"]')).toBeTruthy();
    expect(btn("More filters")).toBeTruthy();
    expect(h.staff.list).toHaveBeenCalledWith({ tab: "open", q: "", category: "", urgency: undefined, cursor: undefined });
  });

  it("each row shows the title, how long it has waited, the urgency, the status and 'business · kind'; only a late one is red", async () => {
    await render();
    const rows = [...host.querySelectorAll("ul[aria-label='Tickets from customers'] button")];
    expect(rows[0]!.textContent).toContain("Product pictures show grey boxes on the Stock page");
    expect(rows[0]!.textContent).toContain("35 min");
    expect(rows[0]!.textContent).toContain("High");
    expect(rows[0]!.textContent).toContain("Working on it");
    expect(rows[0]!.textContent).toContain("Table Story · Kochi · Problem");
    expect(rows[0]!.innerHTML).not.toContain("text-destructive-on-tint");
    expect(rows[1]!.textContent).toContain("Waiting on customer");
    expect(rows[1]!.textContent).toContain("3 days");
    expect(rows[1]!.textContent).toContain("past its reply time");
    expect(rows[1]!.innerHTML).toContain("text-destructive-on-tint");
  });

  it("a chip and a kind live in the address and are sent to the api", async () => {
    await render();
    await click(btn(/^Waiting on customer/));
    expect(h.replace).toHaveBeenCalledWith("/cms/support?tab=waiting", { scroll: false });
    await act(async () => root.unmount());
    root = createRoot(host);
    h.search = "tab=mine&kind=bug";
    await render();
    expect(h.staff.list).toHaveBeenLastCalledWith(expect.objectContaining({ tab: "mine", category: "bug" }));
    expect(text()).toContain("Showing problem tickets only.");
  });

  it("an Improvement row (api category feature) and the Improvement filter agree", async () => {
    h.staff.list.mockResolvedValue({ items: [row({ category: "feature", title: "Let me reorder pictures" })], counts });
    h.search = "kind=improvement";
    await render();
    expect(h.staff.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: "improvement" }));
    expect(text()).toContain("Showing improvement tickets only.");
    const r = host.querySelector("ul[aria-label='Tickets from customers'] button");
    expect(r!.textContent).toContain("Table Story · Kochi · Improvement");
  });

  it("without the support role it says the view is for staff, not that there is nothing", async () => {
    const { ApiError } = await import("@/lib/api");
    h.staff.list.mockRejectedValue(new ApiError("FORBIDDEN", "no", 403));
    await render();
    expect(text()).toContain("This view is for Peakhour staff");
    expect(text()).not.toContain("Nothing open");
  });

  it("a Console session is told to sign in to the CMS, with a link; NO_CMS_ACCESS keeps the role text", async () => {
    const { ApiError } = await import("@/lib/api");
    h.staff.list.mockRejectedValue(new ApiError("CMS_AUTH_REQUIRED", "cms sign-in", 403));
    await render();
    expect(text()).toContain("Sign in to the CMS to see the queue");
    expect(document.body.querySelector('a[href="/auth?next=/cms/support"]')).toBeTruthy();
    expect(text()).not.toContain("This view is for Peakhour staff");
    await act(async () => root.unmount());
    root = createRoot(host);
    h.staff.list.mockRejectedValue(new ApiError("NO_CMS_ACCESS", "no", 403));
    await render();
    expect(text()).toContain("This view is for Peakhour staff");
  });

  it("an error is an error, with Try again and no Report this (the CMS has no dialog)", async () => {
    h.staff.list.mockRejectedValue(new Error("x"));
    await render();
    expect(text()).toContain("Couldn't load the queue.");
    expect(btn("Try again")).toBeTruthy();
    expect(btn("Report this")).toBeUndefined();
  });

  it("an empty list says why, and a filtered empty list says nothing matches", async () => {
    h.staff.list.mockResolvedValue({ items: [], counts: { open: 0, mine: 0, waiting: 0, done: 0 } });
    await render();
    expect(text()).toContain("Nothing open");
    await act(async () => root.unmount());
    root = createRoot(host);
    h.search = "kind=question";
    await render();
    expect(text()).toContain("No tickets match");
  });
});

describe("one ticket", () => {
  beforeEach(() => {
    h.search = "ticket=t1";
  });

  it("shows who and where, the three controls with Peakhour's reason, the reply-time line, what they wrote and what was sent", async () => {
    await render();
    expect(h.staff.detail).toHaveBeenCalledWith("t1");
    expect(text()).toContain("#0412 · Problem · Commerce › Stock · Tara Sebastian (owner), Table Story · Kochi");
    expect(text()).toContain("Set by Peakhour: Stops checking stock by eye · 2 other businesses reported it today");
    for (const l of ["Given to", "Status", "Urgency"]) expect(document.body.querySelector(`[aria-label="${l}"]`), l).toBeTruthy();
    expect(text()).toContain("Nobody yet");
    expect(text()).toContain("The product pictures on the Stock page show grey boxes");
    await click([...document.body.querySelectorAll("summary")].find((s) => s.textContent === "Sent with it"));
    expect(text()).toContain("“Couldn't load pictures”");
    expect(text()).toContain("request 7f3a-21c9");
    expect(text()).toContain("Chrome 131");
    expect(document.body.querySelector('a[href="https://app.test/dashboard/commerce/stock"]')?.textContent).toBe("Open the page they were on");
  });

  it("team notes are drawn as notes the customer cannot see; replies say the customer sees them", async () => {
    await render();
    expect(text()).toContain("Team note · the customer can't see this");
    expect(text()).toContain("Links from Shopify run out after a day");
    expect(text()).toContain("the customer sees this");
  });

  it("Take it assigns the ticket", async () => {
    await render();
    await click(btn("Take it"));
    expect(h.staff.take).toHaveBeenCalledWith("t1");
  });

  it("changing the urgency sends the new level", async () => {
    await render();
    const trigger = document.body.querySelector('[aria-label="Urgency"]') as HTMLElement;
    await act(async () => {
      trigger.focus();
      trigger.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }));
    });
    await flush();
    const option = [...document.body.querySelectorAll('[role="option"]')].find((o) => o.textContent === "Urgent");
    expect(option, "the Urgent option").toBeTruthy();
    await click(option);
    expect(h.staff.patch).toHaveBeenCalledWith("t1", { urgency: "urgent" });
  });

  it("a reply to the customer is confirmed first, then sent as a reply", async () => {
    await render();
    await setValue(box("textarea"), "We're fixing it now.");
    await click(btn("Send"));
    expect(h.staff.message).not.toHaveBeenCalled();
    expect(text()).toContain("Send this to Tara?");
    await click(btn("Send to Tara"));
    expect(h.staff.message).toHaveBeenCalledWith("t1", { body: "We're fixing it now.", audience: "customer" });
    expect(box("textarea").value).toBe("");
  });

  it("Ask and wait is confirmed and asks the api to wait for the customer", async () => {
    await render();
    await setValue(box("textarea"), "Which phone was it?");
    await click(btn("Ask and wait"));
    await click(btn(/^Send and wait for Tara/));
    expect(h.staff.message).toHaveBeenCalledWith("t1", { body: "Which phone was it?", audience: "customer", waitForCustomer: true });
  });

  it("a note for the team needs no confirm and is sent as team", async () => {
    await render();
    await click([...document.body.querySelectorAll("button")].find((b) => b.textContent === "Only our team"));
    await setValue(box("textarea"), "Links expire after a day.");
    await click(btn("Save note"));
    expect(text()).not.toContain("Send this to");
    expect(h.staff.message).toHaveBeenCalledWith("t1", { body: "Links expire after a day.", audience: "team" });
  });

  it("a failed send keeps the words and says so", async () => {
    h.staff.message.mockRejectedValue(new Error("x"));
    await render();
    await setValue(box("textarea"), "Hello");
    await click(btn("Send"));
    await click(btn("Send to Tara"));
    expect(text()).toContain("Couldn't send that. What you wrote is still here.");
    expect(box("textarea").value).toBe("Hello");
  });

  it("Mark done is confirmed, with the reason and the note the customer reads", async () => {
    await render();
    await click(btn("Answered"));
    const note = [...document.body.querySelectorAll("textarea")].find((t) => t.id === "") as HTMLTextAreaElement;
    await setValue(note, "We now refresh picture links daily.");
    await click(btn("Mark done and tell Tara"));
    expect(h.staff.done).not.toHaveBeenCalled();
    expect(text()).toContain("Done · Answered");
    await click(btn("Mark done"));
    expect(h.staff.done).toHaveBeenCalledWith("t1", { outcome: "answered", note: "We now refresh picture links daily." });
  });

  it("marking done says that joined tickets finish too", async () => {
    h.staff.detail.mockResolvedValue(full({ duplicates: { count: 2, items: [{ _id: "t5", ticketNumber: "0415", title: "same", businessName: "Leaf & Loom" }, { _id: "t6", ticketNumber: "0417", title: "same", businessName: "Spice Route" }] } }));
    await render();
    await click(btn("Mark done and tell Tara"));
    expect(text()).toContain("The 2 joined tickets finish the same way and each person is told.");
  });

  it("'Same as another ticket' cannot be marked done without choosing which", async () => {
    await render();
    await click(btn("Same as another"));
    expect(text()).toContain("Choose the ticket this is the same as.");
    expect(btn("Mark done and tell Tara")?.hasAttribute("disabled")).toBe(true);
  });

  it("Join them looks the number up across every tab and joins this ticket to that one, even a waiting one", async () => {
    h.staff.list.mockImplementation(async (p: { q?: string; tab: string }) => (p.q === "0415" && p.tab === "all" ? { items: [row({ _id: "t5", ticketNumber: "0415", status: "waiting" })], counts } : { items: [row()], counts }));
    await render();
    await setValue(document.body.querySelector('input[aria-label="Ticket number to join"]') as HTMLInputElement, "#0415");
    await click([...document.body.querySelectorAll("button")].find((b) => b.textContent === "Join them" && !b.hasAttribute("disabled")));
    expect(h.staff.link).toHaveBeenCalledWith("t1", "t5");
  });

  it.each(["0412", "#0412", "FBK-0412", "fbk-412"])("Join them matches %s to ticket FBK-0412", async (typed) => {
    h.staff.list.mockImplementation(async (p: { q?: string }) => ({ items: p.q ? [row({ _id: "t9", ticketNumber: "FBK-0412" })] : [row()], counts }));
    await render();
    await setValue(document.body.querySelector('input[aria-label="Ticket number to join"]') as HTMLInputElement, typed);
    await click([...document.body.querySelectorAll("button")].find((b) => b.textContent === "Join them" && !b.hasAttribute("disabled")));
    expect(h.staff.link).toHaveBeenCalledWith("t1", "t9");
  });

  it("each similar ticket is offered once, and the one it is already joined to is not offered to join", async () => {
    const s = (id: string, n: string) => ({ _id: id, ticketNumber: n, title: `title ${n}`, businessName: "B", status: "working" });
    h.staff.detail.mockResolvedValue(full({ duplicateOf: s("p1", "0300"), similar: [s("p1", "0300"), s("s1", "0301"), s("s1", "0301"), s("s2", "0302")] }));
    await render();
    expect(text().match(/Same as #\d+/g)).toEqual(["Same as #0301", "Same as #0302"]);
    expect(text()).not.toContain("Same as #0300");
    expect(text()).toContain("title 0301");
  });

  it("the urgency caption follows who set it, and is absent when the api does not say", async () => {
    h.staff.detail.mockResolvedValue(full({ urgencySetBy: "peakhour", urgencyReason: "Stops checking stock" }));
    await render();
    expect(text()).toContain("Set by Peakhour: Stops checking stock");
    await act(async () => root.unmount());
    root = createRoot(host);
    h.staff.detail.mockResolvedValue(full({ urgencySetBy: "staff", urgencySetByName: "Vivek" }));
    await render();
    expect(text()).toContain("Set by Vivek");
    await act(async () => root.unmount());
    root = createRoot(host);
    h.staff.detail.mockResolvedValue(full({ urgencySetBy: undefined }));
    await render();
    expect(text()).not.toContain("Set by ");
  });

  it("Join them says so when no ticket has the number", async () => {
    await render();
    await setValue(document.body.querySelector('input[aria-label="Ticket number to join"]') as HTMLInputElement, "9999");
    await click([...document.body.querySelectorAll("button")].find((b) => b.textContent === "Join them" && !b.hasAttribute("disabled")));
    expect(h.staff.link).not.toHaveBeenCalled();
    expect(text()).toContain("No ticket has that number.");
  });

  it("Look again re-reads it for free, and Peakhour's reading is shown", async () => {
    await render();
    expect(text()).toContain("Shopify picture links run out and Stock keeps the old ones");
    expect(text()).toContain("Refresh the links when the page opens");
    await click(btn("Look again"));
    expect(h.staff.analyze).toHaveBeenCalledWith("t1");
  });

  it("sets the public known-issue title", async () => {
    await render();
    await setValue(document.body.querySelector('input[placeholder^="Product pictures"]') as HTMLInputElement, "Product pictures show grey boxes on Stock");
    await click(btn("Set as known issue"));
    expect(h.staff.setKnown).toHaveBeenCalledWith("t1", { title: "Product pictures show grey boxes on Stock", active: true });
  });

  it("a finished ticket has no composer and no controls to change", async () => {
    h.staff.detail.mockResolvedValue(full({ status: "done", outcome: "fixed" }));
    await render();
    expect(text()).toContain("Done · Fixed");
    h.staff.detail.mockResolvedValue(full({ status: "done" }));
    await render();
    expect(text()).toContain("Done");
    expect(btn("Send")).toBeUndefined();
    expect(btn("Take it")).toBeUndefined();
  });
});
