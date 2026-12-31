// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * The Console Support page, opened as its real page.tsx with the api calls replaced by fakes of the SUPPORT contract shapes.
 * One test per situation in the design: tickets open, we asked you something, first visit, couldn't load; plus who sees which chip,
 * the deep link, the done panel and the reply box.
 */
const h = vi.hoisted(() => ({
  search: "" as string,
  role: "owner" as string,
  cmsUser: false,
  replace: vi.fn(),
  api: {
    summary: vi.fn(),
    list: vi.fn(),
    detail: vi.fn(),
    create: vi.fn(),
    reply: vi.fn(),
    reopen: vi.fn(),
    match: vi.fn(),
    startUpload: vi.fn(),
    completeUpload: vi.fn(),
    attachmentUrl: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(h.search),
  usePathname: () => "/dashboard/support",
  useRouter: () => ({ replace: h.replace, push: vi.fn() }),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => {
    const org = { _id: "o1", name: "Table Story" };
    return { user: { _id: "u1", name: "Tara Sebastian", email: "tara@tablestory.in", preferences: null, cmsUser: h.cmsUser }, org, orgs: [{ ...org, role: h.role }], business: { _id: "b1", name: "Table Story · Kochi" } };
  },
}));
vi.mock("@/hooks/use-support-summary", async () => {
  const { useQuery } = await import("@tanstack/react-query");
  return {
    SUPPORT_SUMMARY_KEY: ["support", "summary"],
    useSupportSummary: (o: { enabled?: boolean } = {}) => useQuery({ queryKey: ["support", "summary"], queryFn: () => h.api.summary(), staleTime: 60_000, enabled: o.enabled ?? true }),
  };
});
vi.mock("@/lib/api/support", async (orig) => ({ ...(await orig<typeof import("@/lib/api/support")>()), supportApi: h.api }));

vi.mock("@/lib/api/support-look", () => ({
  supportLookApi: { allowed: async () => ({ allowed: [] }), ticket: async () => ({ state: "none", ticketOpen: true, looks: [] }), answer: vi.fn() },
}));

const { default: SupportPage } = await import("./page");

// the tick box measures itself, and jsdom has no ResizeObserver
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (o: Partial<Record<string, unknown>> = {}) => ({
  _id: "t1",
  ticketNumber: "0412",
  title: "Product pictures show grey boxes on the Stock page",
  category: "bug",
  module: "commerce",
  moduleLabel: "Commerce › Stock",
  status: "working",
  createdAt: "2026-12-12T10:00:00Z",
  createdByName: "Tara Sebastian",
  mine: true,
  ...o,
});
const list = (items: unknown[], counts = { open: 3, done: 1, mine: 1 }) => ({ items, counts });
const detail = (o: Partial<Record<string, unknown>> = {}) => ({
  ...item(),
  description: "The product pictures on the Stock page show grey boxes since this morning.",
  attachments: [{ id: "a1", name: "stock-grey-boxes.png", contentType: "image/png", size: 240000 }],
  assignedFirstName: "Meera",
  replyTimeLabel: "within 1 working day",
  comments: [
    { _id: "c1", type: "note", internal: true, body: "TEAM SECRET", createdAt: "2026-12-12T11:00:00Z" },
    { _id: "c2", type: "line", body: "Meera picked this up", createdAt: "2026-12-12T11:31:00Z" },
    { _id: "c3", type: "reply", body: "We can see it. A link has expired.", author: "peakhour", authorName: "Meera from Peakhour", mine: false, createdAt: "2026-12-12T11:40:00Z" },
  ],
  ...o,
});

let host: HTMLDivElement;
let root: Root;
const flush = async () => {
  for (let i = 0; i < 4; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
};
async function render() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <SupportPage />
      </QueryClientProvider>,
    );
  });
  await flush();
}
const text = () => host.textContent ?? "";
const button = (label: string | RegExp) => [...host.querySelectorAll("button")].find((b) => (typeof label === "string" ? b.textContent?.trim() === label : label.test(b.textContent ?? "")));
const click = async (el: Element | undefined) => {
  expect(el, "element to click").toBeTruthy();
  await act(async () => void el!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await flush();
};

beforeEach(() => {
  h.search = "";
  h.role = "owner";
  h.cmsUser = false;
  Object.values(h.api).forEach((f) => f.mockReset());
  h.replace.mockReset();
  h.api.summary.mockResolvedValue({ open: 3, waitingOnYou: 0 });
  h.api.list.mockResolvedValue(list([item(), item({ _id: "t2", ticketNumber: "0414", title: "Can I post one reel twice?", category: "question", moduleLabel: "Content › Create", status: "new", mine: false, createdByName: "Asha Thomas" })]));
  h.api.detail.mockResolvedValue(detail());
  h.api.attachmentUrl.mockResolvedValue({ url: "https://files.test/a1.png", expiresAt: "2026-12-19T12:00:00Z" });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("Support, situation 1: tickets open", () => {
  it("lists the business's tickets with a status pill and one line of kind and area, no tags and no tiles", async () => {
    await render();
    expect(host.querySelector("h1")?.textContent).toBe("Support");
    expect(text()).toContain("Product pictures show grey boxes on the Stock page");
    expect(text()).toContain("Problem · Commerce › Stock");
    expect(text()).toContain("Working on it");
    expect(text()).toContain("Question · Content › Create");
    expect(h.api.list).toHaveBeenCalledWith("open", undefined);
  });

  it("an owner has Open and Done chips with counts, and no Raised by me chip", async () => {
    await render();
    const chips = [...host.querySelectorAll('[role="toolbar"] button')].map((b) => b.textContent);
    expect(chips).toEqual(["Open3", "Done1"]);
  });

  it("a member starts on Raised by me, has that chip, and sees the first name of whoever raised each ticket", async () => {
    h.role = "editor";
    await render();
    expect(h.api.list).toHaveBeenCalledWith("mine", undefined);
    const chips = [...host.querySelectorAll('[role="toolbar"] button')].map((b) => ({ t: b.textContent, on: b.getAttribute("aria-pressed") }));
    expect(chips).toEqual([
      { t: "Open3", on: "false" },
      { t: "Done1", on: "false" },
      { t: "Raised by me1", on: "true" },
    ]);
    expect(text()).toContain("Asha");
    expect(text()).toContain("seen only by the owner and admins");
  });

  it("an owner is not told about the member rule", async () => {
    await render();
    expect(text()).not.toContain("seen only by the owner and admins");
  });

  it("pressing a row puts the ticket in the address", async () => {
    await render();
    await click([...host.querySelectorAll("ul[aria-label='Tickets'] button")][1]);
    expect(h.replace).toHaveBeenCalledWith("/dashboard/support?ticket=t2", { scroll: false });
  });

  it("Peakhour's own staff see no staff link either: they work in the CMS", async () => {
    h.cmsUser = true;
    await render();
    expect(host.querySelector('a[href^="/cms"]')).toBeNull();
  });
});

describe("Support, situation 2: we asked you something", () => {
  it("shows the banner with the question and Answer only while something waits", async () => {
    h.api.summary.mockResolvedValue({ open: 3, waitingOnYou: 1 });
    h.api.list.mockResolvedValue(list([item({ _id: "t9", title: "Which phone was the WhatsApp reply from?", status: "waiting" })]));
    await render();
    expect(text()).toContain("We asked you something.");
    expect(text()).toContain("Which phone was the WhatsApp reply from?");
    await click(button("Answer"));
    expect(h.replace).toHaveBeenCalledWith("/dashboard/support?tab=open&ticket=t9", { scroll: false });
  });
  it("no banner when nothing waits", async () => {
    await render();
    expect(text()).not.toContain("We asked you something");
  });
});

describe("Support, situation 3: first visit", () => {
  it("says nothing is here yet and offers Raise a ticket and Ask Peakhour first", async () => {
    h.api.list.mockResolvedValue(list([], { open: 0, done: 0, mine: 0 }));
    await render();
    expect(text()).toContain("Nothing here yet");
    const raised: unknown[] = [];
    window.addEventListener("ph:open-feedback", (e) => raised.push((e as CustomEvent).detail));
    const asked: unknown[] = [];
    window.addEventListener("ph:open-ask", (e) => asked.push(e));
    await click(button("Raise a ticket"));
    await click(button("Ask Peakhour first"));
    expect(raised).toHaveLength(1);
    expect(asked).toHaveLength(1);
  });
  it("a tab with nothing in it is not the first-visit box", async () => {
    h.search = "tab=done";
    h.api.list.mockResolvedValue(list([], { open: 2, done: 0, mine: 0 }));
    await render();
    expect(text()).toContain("Nothing in Done yet");
    expect(text()).not.toContain("Nothing here yet");
  });
});

describe("Support, situation 4: couldn't load", () => {
  it("is an error, not an empty page, and says raising still works", async () => {
    h.api.list.mockRejectedValue(new Error("boom"));
    await render();
    expect(text()).toContain("Couldn't load your tickets.");
    expect(text()).toContain("Raising a new one still works.");
    expect(text()).not.toContain("Nothing here yet");
    expect(button("Report this")).toBeTruthy();
    await click(button("Try again"));
    expect(h.api.list.mock.calls.length).toBeGreaterThan(1);
  });
});

describe("a ticket", () => {
  beforeEach(() => {
    h.search = "ticket=t1";
  });
  it("shows title, status, one meta line, the reply-time line, what they wrote, files and the thread, never a team note", async () => {
    await render();
    expect(h.api.detail).toHaveBeenCalledWith("t1");
    expect(text()).toContain("#0412 · Problem · Commerce › Stock · raised by you");
    expect(text()).toContain("Meera from Peakhour is on it · usually answered within 1 working day");
    expect(text()).toContain("The product pictures on the Stock page show grey boxes");
    expect(host.querySelector('img[alt="stock-grey-boxes.png"]')?.getAttribute("src")).toBe("https://files.test/a1.png");
    expect(text()).toContain("Meera picked this up");
    expect(text()).toContain("We can see it. A link has expired.");
    expect(text()).not.toContain("TEAM SECRET");
    expect(text()).toContain("We tell Tara here, by email and on WhatsApp when this changes.");
    expect(host.querySelector('a[href="/dashboard/settings/preferences"]')).toBeTruthy();
  });

  it("a Peakhour message with no name is from Peakhour, not 'Peakhour from Peakhour'", async () => {
    h.api.detail.mockResolvedValue(detail({ comments: [{ _id: "c9", type: "reply", body: "Fixed on our side.", author: "peakhour", authorName: "", createdAt: "2026-12-12T11:40:00Z" }] }));
    await render();
    expect(text()).toContain("Fixed on our side.");
    expect(text()).toContain("Peakhour · ");
    expect(text()).not.toContain("Peakhour from Peakhour");
  });

  it("bylines: You for mine, the business's own person by name, Peakhour with or without a name", async () => {
    h.api.detail.mockResolvedValue(
      detail({
        comments: [
          { _id: "a", type: "customer", body: "mine one", author: "customer", authorName: "Tara Sebastian", mine: true, createdAt: "2026-12-12T11:40:00Z" },
          { _id: "b", type: "customer", body: "colleague one", author: "customer", authorName: "Asha Thomas", mine: false, createdAt: "2026-12-12T11:41:00Z" },
          { _id: "c", type: "reply", body: "named reply", author: "peakhour", authorName: "Vivek", mine: false, createdAt: "2026-12-12T11:42:00Z" },
          { _id: "d", type: "reply", body: "nameless reply", author: "peakhour", authorName: "", mine: false, createdAt: "2026-12-12T11:43:00Z" },
        ],
      }),
    );
    await render();
    const t = text();
    expect(t).toContain("You · ");
    expect(t).toContain("Asha Thomas · ");
    expect(t).toContain("Vivek from Peakhour · ");
    expect(t).toMatch(/Peakhour · /);
    expect(t).not.toContain("Peakhour from Peakhour");
  });

  it("a waiting ticket says it is waiting for the person", async () => {
    h.api.detail.mockResolvedValue(detail({ status: "waiting" }));
    await render();
    expect(text()).toContain("Waiting for your answer");
  });

  it("a reply goes to the replies route and the box empties", async () => {
    h.api.reply.mockResolvedValue({});
    await render();
    const box = host.querySelector("textarea") as HTMLTextAreaElement;
    expect(button("Send")?.hasAttribute("disabled")).toBe(true);
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      set.call(box, "Here is another screenshot");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const urlCalls = h.api.attachmentUrl.mock.calls.length;
    expect(urlCalls).toBeGreaterThan(0);
    await click(button("Send"));
    expect(h.api.reply).toHaveBeenCalledWith("t1", { body: "Here is another screenshot" });
    // the ticket is read again, the signed picture links are not
    expect(h.api.detail.mock.calls.length).toBeGreaterThan(1);
    expect(h.api.attachmentUrl.mock.calls.length).toBe(urlCalls);
    expect((host.querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
  });

  it("a failed reply keeps what was written and says so", async () => {
    h.api.reply.mockRejectedValue(new Error("boom"));
    await render();
    const box = host.querySelector("textarea") as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, "Hello");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button("Send"));
    expect(text()).toContain("Couldn't send your reply. What you wrote is still here.");
    expect((host.querySelector("textarea") as HTMLTextAreaElement).value).toBe("Hello");
  });

  it("a done ticket shows the reason and the date to open it again, no reply box, and Still a problem reopens it", async () => {
    const until = new Date(Date.now() + 5 * 86_400_000).toISOString();
    h.api.detail.mockResolvedValue(detail({ status: "done", outcome: "fixed", reopenUntil: until, doneNote: "We now refresh picture links daily." }));
    h.api.reopen.mockResolvedValue({});
    await render();
    expect(text()).toContain("Done · Fixed.");
    expect(text()).toContain("Still a problem? You can open it again until");
    expect(text()).toContain("We now refresh picture links daily.");
    expect(host.querySelector("textarea")).toBeNull();
    await click(button("Still a problem"));
    expect(h.api.reopen).toHaveBeenCalledWith("t1");
  });

  it("after 14 days there is no Still a problem, only a new ticket", async () => {
    h.api.detail.mockResolvedValue(detail({ status: "done", outcome: "fixed", reopenUntil: "2026-01-01T00:00:00Z" }));
    await render();
    expect(button("Still a problem")).toBeUndefined();
    expect(button("Raise a new ticket")).toBeTruthy();
  });

  it("a member cannot open a billing or Peaks ticket: the page says who can", async () => {
    h.role = "editor";
    const { ApiError } = await import("@/lib/api");
    h.api.detail.mockRejectedValue(new ApiError("RESTRICTED", "Only owners and admins", 403));
    await render();
    expect(text()).toContain("Only owners and admins can read this ticket");
    expect(host.querySelector("textarea")).toBeNull();
  });

  it("another business's ticket is not found, not forbidden", async () => {
    const { ApiError } = await import("@/lib/api");
    h.api.detail.mockRejectedValue(new ApiError("NOT_FOUND", "nope", 404));
    await render();
    expect(text()).toContain("This ticket isn't in this business");
  });
});

describe("Support, opened from a ticket link", () => {
  it("opens the dialog with the code's line, and an unsent draft of that kind wins", async () => {
    const { RaiseTicketHost } = await import("@/components/support/raise-ticket-host");
    const { saveDraft, draftScope } = await import("@/lib/support/raise");
    const box = async () => {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      h.search = "raise=bug&about=wp-erase";
      await act(async () =>
        root.render(
          <QueryClientProvider client={client}>
            <RaiseTicketHost />
            <SupportPage />
          </QueryClientProvider>,
        ),
      );
      await act(async () => void (await vi.waitFor(() => expect(document.querySelector("[role=dialog] textarea")).toBeTruthy(), { timeout: 4000 })));
      return document.querySelector<HTMLTextAreaElement>("[role=dialog] textarea")!.value;
    };
    expect(await box()).toBe("Erasing a customer's data from my WordPress site did not finish.");
    await act(async () => root.unmount());
    saveDraft({ kind: "bug", text: "my own words", blocking: "no" }, draftScope("u1", "b1"));
    root = createRoot(host);
    expect(await box()).toBe("my own words");
    window.sessionStorage.clear();
  });
});
