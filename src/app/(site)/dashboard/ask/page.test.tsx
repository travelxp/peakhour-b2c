// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { installDomStubs, mount, click, byName, type Mounted } from "@/components/ask/__tests__/dom";

/**
 * The full Ask page takes a question typed on Home (`?q=`) ONCE: the conversation mounts once with it (and so sends it once), the address is cleaned so a reload or
 * Back does not ask it again, and "New conversation" starts empty instead of asking it again.
 */
const h = vi.hoisted(() => ({
  q: null as string | null,
  thread: null as string | null,
  business: "b1",
  mounts: [] as Array<{ threadId: string; resume?: boolean; initialInput?: string; sendInitial?: boolean }>,
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => ({ get: (k: string) => (k === "q" ? h.q : k === "thread" ? h.thread : null) }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: h.business } }) }));
vi.mock("@/components/dashboard/page-shell", () => ({
  PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PageHeader: ({ actions }: { actions?: React.ReactNode }) => <div>{actions}</div>,
}));
vi.mock("@/components/ask/ask-workspace", async () => {
  const React = await import("react");
  function AskWorkspace(p: { threadId: string; resume?: boolean; initialInput?: string; sendInitial?: boolean; onStarted?: () => void }) {
    // One entry per mount: the real conversation sends its initial question on mount.
    React.useEffect(() => {
      h.mounts.push({ threadId: p.threadId, resume: p.resume, initialInput: p.initialInput, sendInitial: p.sendInitial });
      if (p.sendInitial && p.initialInput) p.onStarted?.(); // the real conversation reports its first question
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
  }
  let n = 0;
  return { AskWorkspace, newThreadId: () => `ask-test-${++n}0000000` };
});

const { default: AskPage } = await import("./page");

let m: Mounted;
beforeAll(installDomStubs);
beforeEach(() => {
  h.q = null;
  h.thread = null;
  h.mounts = [];
  window.history.replaceState(null, "", "/dashboard/ask");
});
afterEach(() => m?.unmount());

describe("Ask page with a question from Home", () => {
  it("mounts the conversation once with the question, to be sent, and cleans the address", async () => {
    h.q = "What happened in my store in the last 7 days?";
    window.history.replaceState(null, "", `/dashboard/ask?q=${encodeURIComponent(h.q)}`);
    m = await mount(<AskPage />);
    const withQuestion = h.mounts.filter((x) => x.initialInput === h.q);
    expect(withQuestion).toHaveLength(1);
    expect(withQuestion[0].sendInitial).toBe(true);
    // The question is gone from the address; the address now names the thread instead.
    expect(window.location.search).not.toContain("q=");
    expect(window.location.search).toMatch(/^\?thread=ask-test-/); // the question was sent, so the thread exists
  });

  it("New conversation starts empty: the question is not asked again", async () => {
    h.q = "How are sales?";
    m = await mount(<AskPage />);
    await click(byName("New conversation", m.container));
    const last = h.mounts[h.mounts.length - 1];
    expect(last.initialInput).toBeUndefined();
    expect(h.mounts.filter((x) => x.initialInput === "How are sales?")).toHaveLength(1);
  });

  it("a hard refresh with ?thread= reopens that thread and never sends a question again", async () => {
    h.thread = "ask-0a1b2c3d-1111-2222-3333-444455556666";
    m = await mount(<AskPage />);
    expect(h.mounts).toHaveLength(1);
    expect(h.mounts[0]).toMatchObject({ threadId: h.thread, resume: true, initialInput: undefined });
    expect(window.location.search).toBe(`?thread=${h.thread}`);
  });

  it("puts ?thread= back when the address loses it while the page stays mounted", async () => {
    h.thread = "ask-0a1b2c3d-1111-2222-3333-444455556666";
    m = await mount(<AskPage />);
    // A router.push to the bare page, or the panel's open event, drops the parameter.
    h.thread = null;
    window.history.replaceState(null, "", "/dashboard/ask");
    await m.rerender(<AskPage />);
    expect(window.location.search).toBe("?thread=ask-0a1b2c3d-1111-2222-3333-444455556666");
  });

  it("keeps a new, unsent conversation off the address until its first question goes out", async () => {
    m = await mount(<AskPage />);
    expect(window.location.search).toBe("");
  });

  it("puts ?thread= back when the address loses it while the page stays mounted", async () => {
    h.thread = "ask-0a1b2c3d-1111-2222-3333-444455556666";
    m = await mount(<AskPage />);
    // A router.push to the bare page, or the panel's open event, drops the parameter.
    h.thread = null;
    window.history.replaceState(null, "", "/dashboard/ask");
    await m.rerender(<AskPage />);
    expect(window.location.search).toBe("?thread=ask-0a1b2c3d-1111-2222-3333-444455556666");
  });

  it("keeps a new, unsent conversation off the address until its first question goes out", async () => {
    m = await mount(<AskPage />);
    expect(window.location.search).toBe("");
  });

  it("ignores a ?thread= that is not a thread id", async () => {
    h.thread = "../../etc";
    m = await mount(<AskPage />);
    expect(h.mounts[0].resume).toBe(false);
  });

  it("with no question, nothing is seeded", async () => {
    m = await mount(<AskPage />);
    expect(h.mounts.every((x) => x.initialInput === undefined)).toBe(true);
  });
});
