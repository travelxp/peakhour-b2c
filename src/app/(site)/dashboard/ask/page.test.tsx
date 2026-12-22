// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { installDomStubs, mount, click, byName, type Mounted } from "@/components/ask/__tests__/dom";

/**
 * The full Ask page takes a question typed on Home (`?q=`) ONCE: the conversation mounts once with it (and so sends it once), the address is cleaned so a reload or
 * Back does not ask it again, and "New conversation" starts empty instead of asking it again.
 */
const h = vi.hoisted(() => ({
  q: null as string | null,
  mounts: [] as Array<{ threadId: string; initialInput?: string; sendInitial?: boolean }>,
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => ({ get: (k: string) => (k === "q" ? h.q : null) }) }));
vi.mock("@/components/dashboard/page-shell", () => ({
  PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PageHeader: ({ actions }: { actions?: React.ReactNode }) => <div>{actions}</div>,
}));
vi.mock("@/components/ask/ask-workspace", async () => {
  const React = await import("react");
  function AskWorkspace(p: { threadId: string; initialInput?: string; sendInitial?: boolean }) {
    // One entry per mount: the real conversation sends its initial question on mount.
    React.useEffect(() => {
      h.mounts.push({ threadId: p.threadId, initialInput: p.initialInput, sendInitial: p.sendInitial });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
  }
  let n = 0;
  return { AskWorkspace, newThreadId: () => `t${++n}` };
});

const { default: AskPage } = await import("./page");

let m: Mounted;
beforeAll(installDomStubs);
beforeEach(() => {
  h.q = null;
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
    expect(window.location.search).toBe("");
  });

  it("New conversation starts empty: the question is not asked again", async () => {
    h.q = "How are sales?";
    m = await mount(<AskPage />);
    await click(byName("New conversation", m.container));
    const last = h.mounts[h.mounts.length - 1];
    expect(last.initialInput).toBeUndefined();
    expect(h.mounts.filter((x) => x.initialInput === "How are sales?")).toHaveLength(1);
  });

  it("with no question, nothing is seeded", async () => {
    m = await mount(<AskPage />);
    expect(h.mounts.every((x) => x.initialInput === undefined)).toBe(true);
  });
});
