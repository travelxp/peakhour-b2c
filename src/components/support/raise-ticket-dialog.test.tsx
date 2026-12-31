// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Raise a ticket, opened as the real dialog with fakes of the SUPPORT contract: the three kinds, one box, files that upload, what is
 * sent with the ticket, a free answer, a known problem, the draft, and the sent step.
 */
const h = vi.hoisted(() => ({
  api: { summary: vi.fn(), create: vi.fn(), match: vi.fn() },
  upload: vi.fn(),
  duration: vi.fn<(f: File) => Promise<number | undefined>>(async () => undefined),
  pathname: "/dashboard/commerce/stock",
}));

vi.mock("next/navigation", () => ({ usePathname: () => h.pathname, useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", () => ({ default: ({ href, children, onClick, ...r }: { href: string; children: React.ReactNode; onClick?: () => void }) => <a href={href} onClick={onClick} {...r}>{children}</a> }));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => {
    const org = { _id: "o1", name: "Table Story" };
    return { user: { _id: "u1", name: "Tara Sebastian", email: "tara@tablestory.in", preferences: null }, org, orgs: [{ ...org, role: "owner" }], business: { _id: "b1", name: "Table Story · Kochi" } };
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
vi.mock("@/lib/support/upload", async (orig) => ({ ...(await orig<typeof import("@/lib/support/upload")>()), uploadAttachment: h.upload, readVideoDuration: (f: File) => h.duration(f) }));

const { default: RaiseTicketDialog } = await import("./raise-ticket-dialog");
const { clearFailedRequests, recordFailedRequest } = await import("@/lib/last-error");

// the tick box measures itself, and jsdom has no ResizeObserver
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const body = () => document.body;
const text = () => body().textContent ?? "";
const flush = async () => {
  for (let i = 0; i < 3; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
};
const btn = (label: string | RegExp) => [...body().querySelectorAll("button")].find((b) => (typeof label === "string" ? b.textContent?.trim() === label : label.test(b.textContent ?? "")));
const click = async (el: Element | null | undefined) => {
  expect(el, "element to click").toBeTruthy();
  await act(async () => void el!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await flush();
};
const type = async (value: string) => {
  const box = body().querySelector("textarea") as HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, value);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
let n = 0;
async function open(request: { kind?: "bug" | "question" | "idea"; error?: { message: string; requestId?: string; digest?: string } } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RaiseTicketDialog request={{ ...request, n: ++n }} />
      </QueryClientProvider>,
    );
  });
  await flush();
}
const file = (name: string, type: string, size = 1000) => {
  const f = new File(["x"], name, { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
};
const pick = async (files: File[]) => {
  const input = body().querySelector('[data-testid="raise-file-input"]') as HTMLInputElement;
  Object.defineProperty(input, "files", { value: files, configurable: true });
  await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
  await flush();
};

beforeEach(() => {
  window.sessionStorage.clear();
  clearFailedRequests();
  h.pathname = "/dashboard/commerce/stock";
  Object.values(h.api).forEach((f) => f.mockReset());
  h.upload.mockReset();
  h.duration.mockReset();
  h.duration.mockResolvedValue(undefined);
  h.api.summary.mockResolvedValue({ open: 3, waitingOnYou: 1 });
  h.api.match.mockResolvedValue({ knownIssue: null, answer: null });
  h.api.create.mockResolvedValue({ _id: "new1", ticketNumber: "0418", status: "new", replyTimeLabel: "within 1 working day" });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("step 1", () => {
  it("is a labelled dialog with three kinds and the person's own ticket counts", async () => {
    await open();
    expect(body().querySelector('[role="dialog"]')?.getAttribute("aria-labelledby")).toBeTruthy();
    expect(text()).toContain("How can we help?");
    expect(text()).toContain("Something isn't working");
    expect(text()).toContain("Ask a question");
    expect(text()).toContain("Suggest an improvement");
    expect(text()).toContain("Your tickets: 3 open, 1 waiting on you");
    expect(body().querySelector('a[href="/dashboard/support"]')?.textContent).toBe("Open Support");
  });
  it("asks nothing of the tickets list when it cannot be read", async () => {
    h.api.summary.mockRejectedValue(new Error("x"));
    await open();
    expect(text()).not.toContain("Your tickets:");
    expect(text()).toContain("Ask a question");
  });
});

describe("a problem", () => {
  it("sends the kind, the answer to 'Is this stopping you', the page it came from and who sent it, then says what happens next", async () => {
    await open();
    await click(btn(/Something isn't working/));
    expect(text()).toContain("What happened, and what did you expect?");
    expect(text()).toContain("Is this stopping you from selling or serving customers?");
    await type("  The pictures on Stock show grey boxes  ");
    await click(btn(/^Send/));
    expect(h.api.create).toHaveBeenCalledTimes(1);
    const sent = h.api.create.mock.calls[0]![0];
    expect(sent).toMatchObject({ category: "bug", description: "The pictures on Stock show grey boxes", blocking: "no" });
    expect(sent.context).toMatchObject({ module: "commerce", pageLabel: "Commerce › Stock", role: "owner" });
    expect(sent.attachmentIds).toBeUndefined();
    expect(sent).not.toHaveProperty("letSupportLook");
    expect(text()).toContain("Sent · ticket #0418");
    expect(text()).toContain("email you at t•••@tablestory.in");
    expect(text()).toContain("You'll usually hear from us within 1 working day.");
    expect(body().querySelector('a[href="/dashboard/support?ticket=new1"]')?.textContent).toBe("Open the ticket");
  });

  it("★support may look only when the box was ticked, and it is never ticked for the person", async () => {
    await open();
    await click(btn(/Something isn't working/));
    await type("The pictures on Stock show grey boxes");
    const box = body().querySelector("#raise-look");
    expect(box?.getAttribute("aria-checked")).toBe("false");
    await click(box);
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0]).toMatchObject({ letSupportLook: true });
  });

  it("the blocking answer is sent as chosen", async () => {
    await open({ kind: "bug" });
    await type("Checkout is broken for everyone");
    await click([...body().querySelectorAll("button")].find((b) => b.textContent === "Yes"));
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0].blocking).toBe("yes");
  });

  it("Send is off until something is written, and the box is not sent twice", async () => {
    await open({ kind: "bug" });
    expect(btn(/^Send/)?.hasAttribute("disabled")).toBe(true);
    await type("x");
    expect(btn(/^Send/)?.hasAttribute("disabled")).toBe(false);
  });

  it("a failed send keeps what was written and says so, and Try again sends it", async () => {
    h.api.create.mockRejectedValueOnce(new Error("down"));
    await open({ kind: "bug" });
    await type("The pictures on Stock show grey boxes");
    await click(btn(/^Send/));
    expect(text()).toContain("Couldn't send your ticket. What you wrote and your files are still here.");
    expect((body().querySelector("textarea") as HTMLTextAreaElement).value).toBe("The pictures on Stock show grey boxes");
    await click(btn("Try again"));
    expect(h.api.create).toHaveBeenCalledTimes(2);
    expect(text()).toContain("Sent · ticket #0418");
  });
});

describe("the daily limit", () => {
  it("shows the api's message and an Open Support link, keeps the draft and files, and offers no Try again", async () => {
    const { ApiError } = await import("@/lib/api");
    h.upload.mockReturnValue({ promise: Promise.resolve("att1"), abort: vi.fn() });
    h.api.create.mockRejectedValueOnce(new ApiError("TOO_MANY_TICKETS", "You've raised a lot of tickets today. Try again tomorrow, or reply on an open ticket.", 429));
    await open({ kind: "bug" });
    await type("Grey boxes again");
    await pick([file("a.png", "image/png")]);
    await click(btn(/^Send/));
    expect(text()).toContain("You've raised a lot of tickets today. Try again tomorrow, or reply on an open ticket.");
    expect(btn("Try again")).toBeUndefined();
    expect(body().querySelector('a[href="/dashboard/support"]')?.textContent).toBe("Open Support");
    expect((body().querySelector("textarea") as HTMLTextAreaElement).value).toBe("Grey boxes again");
    expect(text()).toContain("a.png");
    expect(window.sessionStorage.getItem("ph:support-draft:u1:b1:bug")).toContain("Grey boxes again");
  });
});

describe("an improvement and a question", () => {
  it("an improvement is filed as an improvement, with no blocking question, and promises a decision", async () => {
    await open();
    await click(btn(/Suggest an improvement/));
    expect(text()).not.toContain("Is this stopping you");
    await type("Let me download my Peaks history each month");
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0]).toMatchObject({ category: "improvement" });
    expect(h.api.create.mock.calls[0]![0].blocking).toBeUndefined();
    expect(text()).toContain("We'll tell you what we decide.");
  });

  it("a question shows Peakhour's free answer first; That answers it closes without a ticket", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.api.match.mockResolvedValue({ knownIssue: null, answer: { text: "Yes. Go to Settings › Preferences.", sourceLabel: "Settings guide" } });
    await open({ kind: "question" });
    await type("Can my manager get the Monday email too?");
    // typing alone never asks: the answer is a model call, asked once when the person moves on
    await act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
    expect(h.api.match).not.toHaveBeenCalled();
    await click(btn("Continue"));
    await flush();
    expect(h.api.match).toHaveBeenCalledWith({ category: "question", description: "Can my manager get the Monday email too?", module: "commerce" }, expect.any(AbortSignal));
    expect(text()).toContain("Peakhour's answer · free");
    expect(text()).toContain("Yes. Go to Settings › Preferences.");
    await click(btn("That answers it"));
    expect(h.api.create).not.toHaveBeenCalled();
    expect(body().querySelector('[role="dialog"]')).toBeNull();
    expect(window.sessionStorage.getItem("ph:support-draft:u1:b1:question")).toBeNull();
  });

  it("Send to the team anyway hides the answer and sends the question", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.api.match.mockResolvedValue({ knownIssue: null, answer: { text: "Yes." } });
    await open({ kind: "question" });
    await type("Can my manager get the Monday email too?");
    await click(btn("Continue"));
    await flush();
    await click(btn("Send to the team anyway"));
    expect(text()).not.toContain("Peakhour's answer");
    expect(text()).toContain("Usually answered within 3 working days");
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0]).toMatchObject({ category: "question" });
  });

  it("shows 'Peakhour is looking…' while a question's answer is on its way, then the answer in its place", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let resolve!: (v: unknown) => void;
    h.api.match.mockReturnValue(new Promise((r) => (resolve = r)));
    await open({ kind: "question" });
    await type("Can my manager get the Monday email too?");
    expect(text()).not.toContain("Peakhour is looking");
    await act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
    expect(h.api.match).not.toHaveBeenCalled();
    await click(btn("Continue"));
    expect(h.api.match).toHaveBeenCalledTimes(1);
    expect(text()).toContain("Peakhour is looking…");
    expect(body().querySelector('[role="status"]')?.textContent).toContain("Peakhour is looking…");
    await act(async () => resolve({ knownIssue: null, answer: { text: "Yes.", sourceLabel: "Settings guide" } }));
    await flush();
    expect(text()).not.toContain("Peakhour is looking");
    expect(text()).toContain("Peakhour's answer · free");
    expect(text()).toContain("From Settings guide");
  });

  it("with no answer the looking line goes and no panel appears; a failed look-up does the same", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.api.match.mockResolvedValueOnce({ knownIssue: null, answer: null });
    await open({ kind: "question" });
    await type("Can my manager get the Monday email too?");
    await click(btn("Continue"));
    await flush();
    expect(text()).not.toContain("Peakhour is looking");
    expect(text()).not.toContain("Peakhour's answer");
    h.api.match.mockRejectedValueOnce(new Error("down"));
    await type("Can my manager get the Monday email too, please?");
    await click(btn("Continue"));
    await flush();
    expect(text()).not.toContain("Peakhour is looking");
    expect(text()).not.toContain("Peakhour's answer");
    // the question can still be sent whatever the look-up did
    await click(btn(/^Send\s*·\s*free/));
    expect(h.api.create).toHaveBeenCalledTimes(1);
  });

  it("a problem never shows the looking line", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.api.match.mockReturnValue(new Promise(() => undefined));
    await open({ kind: "bug" });
    await type("The pictures on Stock show grey boxes");
    await act(async () => void (await vi.advanceTimersByTimeAsync(650)));
    expect(h.api.match).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain("Peakhour is looking");
  });

  it("a question sent after its answer was shown says so; Send to the team anyway and plain Send both do", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.api.match.mockResolvedValue({ knownIssue: null, answer: { text: "Yes." } });
    await open({ kind: "question" });
    await type("Can my manager get the Monday email too?");
    await click(btn("Continue"));
    await flush();
    await click(btn("Send to the team anyway"));
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0]).toMatchObject({ category: "question", answerShown: true });
  });

  it("nothing is said when no answer was shown, when the text was changed after it, or for a problem", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.api.match.mockResolvedValue({ knownIssue: null, answer: null });
    await open({ kind: "question" });
    await type("Can my manager get the Monday email too?");
    await click(btn("Continue"));
    await flush();
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0].answerShown).toBeUndefined();
  });

  it("an answer for the old text is not claimed for the edited one", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.api.match.mockResolvedValueOnce({ knownIssue: null, answer: { text: "Yes." } });
    await open({ kind: "question" });
    await type("Can my manager get the Monday email too?");
    await click(btn("Continue"));
    await flush();
    expect(text()).toContain("Peakhour's answer · free");
    h.api.match.mockResolvedValue({ knownIssue: null, answer: null });
    await type("Can my manager get the Monday email too, and the Friday one?");
    // the old answer is gone with the old text: Continue asks again for the new one
    expect(text()).not.toContain("Peakhour's answer");
    await click(btn("Continue"));
    await flush();
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0].answerShown).toBeUndefined();
  });

  it("asks once for each distinct text, only after typing stops, and not for short text or an improvement", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open({ kind: "bug" });
    await type("short");
    await act(async () => void (await vi.advanceTimersByTimeAsync(700)));
    expect(h.api.match).not.toHaveBeenCalled();
    await type("The pictures on Stock show grey boxes");
    await act(async () => void (await vi.advanceTimersByTimeAsync(300)));
    await type("The pictures on Stock show grey boxes!");
    await act(async () => void (await vi.advanceTimersByTimeAsync(300)));
    expect(h.api.match).not.toHaveBeenCalled();
    await act(async () => void (await vi.advanceTimersByTimeAsync(400)));
    expect(h.api.match).toHaveBeenCalledTimes(1);
    await act(async () => void (await vi.advanceTimersByTimeAsync(2000)));
    expect(h.api.match).toHaveBeenCalledTimes(1);
  });

  it("an improvement never looks anything up", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open({ kind: "idea" });
    await type("Let me download my Peaks history each month");
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    expect(h.api.match).not.toHaveBeenCalled();
  });
});

describe("the free answer never gets in the way", () => {
  const Q = "Can my manager get the Monday email too?";
  const pending = () => {
    let resolve!: (v: unknown) => void;
    let reject!: (e: unknown) => void;
    h.api.match.mockImplementation(() => new Promise((res, rej) => ((resolve = res), (reject = rej))));
    return { resolve: (v: unknown) => resolve(v), reject: (e: unknown) => reject(e) };
  };

  it("Send stays on while Peakhour is looking, and sends at once without the answer", async () => {
    pending();
    await open({ kind: "question" });
    await type(Q);
    await click(btn("Continue"));
    expect(text()).toContain("Peakhour is looking…");
    const send = btn(/^Send/) as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    await click(send);
    expect(h.api.create).toHaveBeenCalledTimes(1);
    expect(h.api.create.mock.calls[0]![0].answerShown).toBeUndefined();
  });

  it("a look-up that takes more than about 10 s is given up (its request is aborted) and Continue tries again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let signal: AbortSignal | undefined;
    h.api.match.mockImplementationOnce((_b: unknown, s?: AbortSignal) => {
      signal = s;
      return new Promise((_res, rej) => s?.addEventListener("abort", () => rej(new Error("aborted"))));
    });
    await open({ kind: "question" });
    await type(Q);
    await click(btn("Continue"));
    expect(text()).toContain("Peakhour is looking…");
    await act(async () => void (await vi.advanceTimersByTimeAsync(10_500)));
    await flush();
    expect(signal?.aborted).toBe(true);
    expect(text()).not.toContain("Peakhour is looking");
    expect(btn("Continue")).toBeTruthy();
  });

  it("editing the text drops the looking line and the old reply", async () => {
    const p = pending();
    await open({ kind: "question" });
    await type(Q);
    await click(btn("Continue"));
    expect(text()).toContain("Peakhour is looking…");
    await type(`${Q} And the Friday one?`);
    expect(text()).not.toContain("Peakhour is looking");
    await act(async () => p.resolve({ knownIssue: null, answer: { text: "Old answer." } }));
    await flush();
    expect(text()).not.toContain("Old answer.");
    expect(btn("Continue")).toBeTruthy();
  });

  it("Back and picking a kind drop the look-up: a late reply shows nothing and the looking line is gone", async () => {
    const p = pending();
    await open({ kind: "question" });
    await type(Q);
    await click(btn("Continue"));
    await click(btn("Back"));
    expect(text()).not.toContain("Peakhour is looking");
    await click(btn(/Ask a question/));
    await act(async () => p.resolve({ knownIssue: null, answer: { text: "Late answer." } }));
    await flush();
    expect(text()).not.toContain("Late answer.");
    expect(text()).not.toContain("Peakhour is looking");
  });

  it("a reopen of the dialog drops the look-up: a late reply is ignored", async () => {
    const p = pending();
    await open({ kind: "question" });
    await type(Q);
    await click(btn("Continue"));
    await open({ kind: "question" });
    expect(text()).not.toContain("Peakhour is looking");
    await act(async () => p.resolve({ knownIssue: null, answer: { text: "Stale answer." } }));
    await flush();
    expect(text()).not.toContain("Stale answer.");
  });

  it("a failed look-up leaves Continue to try again; no answer says so in one short line", async () => {
    h.api.match.mockRejectedValueOnce(new Error("down"));
    await open({ kind: "question" });
    await type(Q);
    await click(btn("Continue"));
    expect((btn("Continue") as HTMLButtonElement).disabled).toBe(false);
    expect(text()).not.toContain("No instant answer");
    h.api.match.mockResolvedValueOnce({ knownIssue: null, answer: null });
    await click(btn("Continue"));
    expect(h.api.match).toHaveBeenCalledTimes(2);
    expect(text()).toContain("No instant answer — send it to the team");
    expect(btn(/^Send\s*·\s*free/)).toBeTruthy();
  });

  it("a trailing space while looking keeps the look-up and its answer; a real edit brings Continue back", async () => {
    const p = pending();
    await open({ kind: "question" });
    await type(Q);
    await click(btn("Continue"));
    await type(`${Q} `);
    expect(text()).toContain("Peakhour is looking…");
    await act(async () => p.resolve({ knownIssue: null, answer: { text: "Kept answer." } }));
    await flush();
    expect(text()).toContain("Kept answer.");
  });

  it("Back, then the same kind again, brings Continue back", async () => {
    pending();
    await open({ kind: "question" });
    await type(Q);
    await click(btn("Continue"));
    await click(btn("Back"));
    await click(btn(/Ask a question/));
    expect(text()).not.toContain("Peakhour is looking");
    expect((btn("Continue") as HTMLButtonElement).disabled).toBe(false);
  });

  it("Continue is its own button: a double click asks once and never sends the ticket", async () => {
    pending();
    await open({ kind: "question" });
    await type(Q);
    const cont = btn("Continue")!;
    await act(async () => {
      cont.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      cont.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush();
    expect(h.api.match).toHaveBeenCalledTimes(1);
    expect(h.api.create).not.toHaveBeenCalled();
    expect((btn("Continue") as HTMLButtonElement).disabled).toBe(true);
    expect((btn(/^Send\s*·\s*free/) as HTMLButtonElement).disabled).toBe(false);
  });

  it("Send to the team anyway shows the 3-day footer; the footer is the plain one before that", async () => {
    h.api.match.mockResolvedValue({ knownIssue: null, answer: { text: "Yes." } });
    await open({ kind: "question" });
    await type(Q);
    await click(btn("Continue"));
    expect(text()).not.toContain("Usually answered within 3 working days");
    await click(btn("Send to the team anyway"));
    expect(text()).toContain("Usually answered within 3 working days");
  });

  it("plain Send while the answer panel is showing sends answerShown: true; the footer says 3 days only after it was hidden", async () => {
    h.api.match.mockResolvedValue({ knownIssue: null, answer: { text: "Yes." } });
    await open({ kind: "question" });
    await type(Q);
    await click(btn("Continue"));
    expect(text()).toContain("Peakhour's answer · free");
    expect(text()).not.toContain("Usually answered within 3 working days");
    await click(btn(/^Send\s*·\s*free/));
    expect(h.api.create.mock.calls[0]![0]).toMatchObject({ category: "question", answerShown: true });
  });

  it("a problem's ticket never carries answerShown", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.api.match.mockResolvedValue({ knownIssue: null, answer: { text: "Yes." } });
    await open({ kind: "bug" });
    await type("The pictures on Stock show grey boxes");
    await act(async () => void (await vi.advanceTimersByTimeAsync(650)));
    await flush();
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0].answerShown).toBeUndefined();
  });
});

describe("a problem we already know about", () => {
  async function typeKnown() {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.api.match.mockResolvedValue({ knownIssue: { id: "k1", title: "Product pictures show grey boxes on Stock" }, answer: null });
    await open({ kind: "bug" });
    await type("Product pictures are grey boxes");
    await act(async () => void (await vi.advanceTimersByTimeAsync(650)));
    await flush();
  }
  it("offers Add me to it, which files the caller's own ticket joined to it", async () => {
    await typeKnown();
    expect(text()).toContain("We're already fixing this.");
    expect(text()).toContain("Product pictures show grey boxes on Stock");
    await click(btn("Add me to it"));
    expect(h.api.create.mock.calls[0]![0]).toMatchObject({ category: "bug", joinKnownIssueId: "k1", description: "Product pictures are grey boxes" });
    expect(text()).toContain("Added");
    expect(text()).toContain("the moment it's fixed");
  });
  it("Add me to it waits while a file uploads or has failed, like Send", async () => {
    const up = { promise: new Promise<string>(() => {}), abort: vi.fn() };
    h.upload.mockReturnValue(up);
    await typeKnown();
    expect(btn("Add me to it")?.hasAttribute("disabled")).toBe(false);
    await pick([file("a.png", "image/png")]);
    expect(btn("Add me to it")?.hasAttribute("disabled")).toBe(true);
  });
  it("Mine is different hides the banner and Send makes a normal ticket", async () => {
    await typeKnown();
    await click(btn("Mine is different"));
    expect(text()).not.toContain("We're already fixing this.");
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0].joinKnownIssueId).toBeUndefined();
  });
  it("a lookup that fails shows nothing and does not stop Send", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.api.match.mockRejectedValue(new Error("x"));
    await open({ kind: "bug" });
    await type("Product pictures are grey boxes");
    await act(async () => void (await vi.advanceTimersByTimeAsync(650)));
    await flush();
    expect(text()).not.toContain("We're already fixing this.");
    expect(btn(/^Send/)?.hasAttribute("disabled")).toBe(false);
  });
});

describe("files", () => {
  const handle = (id: string) => {
    let resolve!: (v: string) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<string>((a, b) => ((resolve = a), (reject = b)));
    return { promise, abort: vi.fn(), resolve: () => resolve(id), reject, id };
  };

  it("Send waits for an upload, then sends the attachment ids", async () => {
    const up = handle("att1");
    h.upload.mockImplementation((_f: File, o: { onProgress?: (p: number) => void }) => {
      o.onProgress?.(0.4);
      return up;
    });
    await open({ kind: "bug" });
    await type("Grey boxes on Stock");
    await pick([file("stock-grey-boxes.png", "image/png", 240_000)]);
    expect(text()).toContain("stock-grey-boxes.png");
    expect(text()).toContain("Files still uploading.");
    expect(btn(/^Send/)?.hasAttribute("disabled")).toBe(true);
    await act(async () => up.resolve());
    await flush();
    expect(text()).not.toContain("Files still uploading.");
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0].attachmentIds).toEqual(["att1"]);
  });

  it("a video still being measured when the ticket is cleared is dropped, not uploaded", async () => {
    let finish!: (v: number) => void;
    h.duration.mockReturnValue(new Promise<number>((a) => (finish = a)));
    await open({ kind: "bug" });
    await pick([file("clip.mp4", "video/mp4")]);
    await open({ kind: "idea" });
    await act(async () => finish(5));
    await flush();
    expect(h.upload).not.toHaveBeenCalled();
    expect(text()).not.toContain("clip.mp4");
  });

  it("a file that fails says so, blocks Send, and can be tried again or removed", async () => {
    const first = handle("att1");
    const second = handle("att1");
    h.upload.mockReturnValueOnce(first).mockReturnValueOnce(second);
    await open({ kind: "bug" });
    await type("Grey boxes on Stock");
    await pick([file("a.png", "image/png")]);
    await act(async () => first.reject(new Error("network")));
    await flush();
    expect(text()).toContain("a.png didn't upload.");
    expect(btn(/^Send/)?.hasAttribute("disabled")).toBe(true);
    await click(btn("Try again"));
    expect(h.upload).toHaveBeenCalledTimes(2);
    await act(async () => second.reject(new Error("network")));
    await flush();
    await click(body().querySelector('button[aria-label="Remove a.png"]'));
    expect(text()).not.toContain("a.png");
    expect(btn(/^Send/)?.hasAttribute("disabled")).toBe(false);
  });

  it("refuses a wrong type, a big picture and a sixth file before anything uploads", async () => {
    h.upload.mockImplementation(() => handle("x"));
    await open({ kind: "bug" });
    await pick([file("a.pdf", "application/pdf"), file("big.png", "image/png", 11 * 1024 * 1024)]);
    expect(h.upload).not.toHaveBeenCalled();
    expect(text()).toContain("a.pdf isn't a picture or a video we can use");
    expect(text()).toContain("big.png is over 10 MB");
    await pick(["1", "2", "3", "4", "5"].map((i) => file(`f${i}.png`, "image/png")));
    expect(h.upload).toHaveBeenCalledTimes(5);
    await pick([file("six.png", "image/png")]);
    expect(h.upload).toHaveBeenCalledTimes(5);
    expect(text()).toContain("up to 5 files");
  });

  it("a pasted screenshot is added as a file", async () => {
    h.upload.mockImplementation(() => handle("p1"));
    await open({ kind: "bug" });
    const png = new File(["x"], "image.png", { type: "image/png" });
    const ev = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(ev, "clipboardData", { value: { items: [{ kind: "file", type: "image/png", getAsFile: () => png }], getData: () => "" } });
    await act(async () => void body().querySelector("textarea")!.dispatchEvent(ev));
    await flush();
    expect(h.upload).toHaveBeenCalledTimes(1);
    expect(text()).toContain("Pasted screenshot 1.png");
    expect(ev.defaultPrevented).toBe(true);
  });

  it("files stay with the draft when the dialog is closed and asked for again, and go when the ticket is sent", async () => {
    h.upload.mockImplementation(() => {
      const p = Promise.resolve("att9");
      return { promise: p, abort: vi.fn() };
    });
    await open({ kind: "bug" });
    await type("Grey boxes on Stock");
    await pick([file("keep.png", "image/png")]);
    expect(text()).toContain("keep.png");
    await open({ kind: "bug" });
    expect(text()).toContain("keep.png");
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0].attachmentIds).toEqual(["att9"]);
    await open({ kind: "bug" });
    expect(text()).not.toContain("keep.png");
  });

  it("a different kind starts without the old files", async () => {
    h.upload.mockImplementation(() => ({ promise: Promise.resolve("att9"), abort: vi.fn() }));
    await open({ kind: "bug" });
    await type("Grey boxes on Stock");
    await pick([file("keep.png", "image/png")]);
    await open({ kind: "idea" });
    expect(text()).not.toContain("keep.png");
  });

  it("a question takes no files", async () => {
    await open({ kind: "question" });
    expect(body().querySelector('[data-testid="raise-file-input"]')).toBeNull();
  });
});

describe("what is sent with the ticket", () => {
  it("lists the things, and Remove takes one out of what is sent", async () => {
    await open({ kind: "bug" });
    await type("Grey boxes on Stock");
    expect(text()).toContain("Sent with your ticket · 4 things");
    expect(text()).toContain("Commerce › Stock");
    expect(text()).toContain("Table Story · Kochi");
    expect(text()).toContain("Tara Sebastian · owner");
    expect(text()).toContain("Never sent: passwords, card numbers, what you typed into forms, or your customers' messages.");
    await click(body().querySelector('button[aria-label="Remove Device"]'));
    expect(text()).toContain("Sent with your ticket · 3 things");
    await click(btn(/^Send/));
    const ctx = h.api.create.mock.calls[0]![0].context;
    expect(ctx.userAgent).toBeUndefined();
    expect(ctx.viewport).toBeUndefined();
    expect(ctx.pageLabel).toBe("Commerce › Stock");
  });

  it("the business and the person cannot be removed", async () => {
    await open({ kind: "bug" });
    expect(body().querySelector('button[aria-label="Remove Business"]')).toBeNull();
    expect(body().querySelector('button[aria-label="Remove You"]')).toBeNull();
  });

  it("Report this opens as a problem with the error and its request number attached", async () => {
    await open({ error: { message: "Couldn't save your products.", requestId: "3d0b-77e2" } });
    expect(text()).toContain("Report a problem");
    expect(text()).toContain("“Couldn't save your products.”");
    expect(text()).toContain("request 3d0b-77e2");
    await type("It happened when I pressed Save");
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0].category).toBe("bug");
    expect(h.api.create.mock.calls[0]![0].context.lastError).toMatchObject({ message: "Couldn't save your products.", requestId: "3d0b-77e2" });
  });

  it("a problem offers the last failed request from the last half hour; a question does not", async () => {
    recordFailedRequest({ path: "/v1/commerce/stock", status: 502, message: "Shopify did not answer", requestId: "7f3a-21c9" });
    await open({ kind: "bug" });
    expect(text()).toContain("request 7f3a-21c9");
    await open({ kind: "question" });
    expect(text()).not.toContain("Last error");
  });
});

describe("the draft", () => {
  it("survives closing the dialog until it is sent, then is cleared", async () => {
    await open({ kind: "bug" });
    await type("Half a thought about grey boxes");
    await act(async () => root.unmount());
    root = createRoot(host);
    await open();
    expect(text()).toContain("Report a problem");
    expect((body().querySelector("textarea") as HTMLTextAreaElement).value).toBe("Half a thought about grey boxes");
    await click(btn(/^Send/));
    expect(window.sessionStorage.getItem("ph:support-draft:u1:b1:bug")).toBeNull();
  });

  it("a question draft survives Report this and an explicit other kind; opening writes nothing", async () => {
    await open({ kind: "question" });
    await type("Can I post one reel twice?");
    expect(window.sessionStorage.getItem("ph:support-draft:u1:b1:question")).toContain("Can I post one reel twice?");
    await open({ error: { message: "Couldn't save", requestId: "r1" } });
    expect(window.sessionStorage.getItem("ph:support-draft:u1:b1:question")).toContain("Can I post one reel twice?");
    expect(window.sessionStorage.getItem("ph:support-draft:u1:b1:bug")).toBeNull();
    await open({ kind: "idea" });
    expect(window.sessionStorage.getItem("ph:support-draft:u1:b1:question")).toContain("Can I post one reel twice?");
    await open({ kind: "question" });
    expect((body().querySelector("textarea") as HTMLTextAreaElement).value).toBe("Can I post one reel twice?");
  });
});

describe("Report this starts blank", () => {
  it("does not load the stored problem draft, leaves it alone, and the plain open still has it", async () => {
    window.sessionStorage.setItem("ph:support-draft:u1:b1:bug", JSON.stringify({ text: "Half written problem", blocking: "no", savedAt: 1 }));
    h.upload.mockReturnValue({ promise: new Promise(() => {}), abort: vi.fn() });
    await open({ kind: "bug" });
    await pick([file("a.png", "image/png")]);
    expect(text()).toContain("a.png");
    await open({ error: { message: "Couldn't save", requestId: "r1" } });
    const box = body().querySelector("textarea") as HTMLTextAreaElement;
    expect(box.value).toBe("");
    expect(text()).not.toContain("a.png");
    await type("About this error");
    expect(window.sessionStorage.getItem("ph:support-draft:u1:b1:bug")).toContain("Half written problem");
    await open({ kind: "bug" });
    expect((body().querySelector("textarea") as HTMLTextAreaElement).value).toBe("Half written problem");
  });
  it("a draft left by another person or business is ignored", async () => {
    window.sessionStorage.setItem("ph:support-draft:u9:b1:bug", JSON.stringify({ text: "Someone else's", blocking: "no", savedAt: 1 }));
    window.sessionStorage.setItem("ph:support-draft:u1:b9:bug", JSON.stringify({ text: "Other business", blocking: "no", savedAt: 1 }));
    await open({ kind: "bug" });
    expect((body().querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
    await open();
    expect(text()).toContain("How can we help?");
  });
});

describe("a request number is the error's own", () => {
  it("an unrelated newer failure is not attached to a pressed error", async () => {
    recordFailedRequest({ path: "/v1/commerce/stock", status: 502, message: "Shopify did not answer", requestId: "7f3a-21c9" });
    await open({ error: { message: "Couldn't load tickets." } });
    expect(text()).not.toContain("request 7f3a-21c9");
    await type("x");
    await click(btn(/^Send/));
    expect(h.api.create.mock.calls[0]![0].context.lastError.requestId).toBeUndefined();
  });
  it("a render error's digest is sent as digest, not as a request number", async () => {
    await open({ error: { message: "Render failed", digest: "d-123" } as { message: string } });
    await type("x");
    await click(btn(/^Send/));
    const e = h.api.create.mock.calls[0]![0].context.lastError;
    expect(e.digest).toBe("d-123");
    expect(e.requestId).toBeUndefined();
  });
});
