import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { StorefrontThread } from "@/hooks/use-wa-conversations";
import { createComposerStore } from "@/lib/wa-inbox-reply";
import { waitsForDecision } from "@/lib/storefront-handover";

// OR-X step 3: a website chat escalated only because an order request waits. Markup only; the hooks are replaced.
const h = vi.hoisted(() => ({ mutation: { isPending: false, mutate: () => {}, mutateAsync: async () => ({}) } }));
vi.mock("@/hooks/use-wa-conversations", () => ({
  useInboxPrices: () => ({ data: { customerSummary: 10, suggestReply: 5 }, isSuccess: true }),
  useRefreshSummary: () => h.mutation,
  useSuggestReply: () => h.mutation,
  useWaReply: () => h.mutation,
  useWaHandoff: () => h.mutation,
  useWaResume: () => h.mutation,
}));

const { StorefrontFooter } = await import("./storefront-live");
const { StatusPill } = await import("./inbox-badges");

const thread = (over: Partial<StorefrontThread> = {}): StorefrontThread => ({
  threadId: "storefront:abc", channel: "storefront", contactName: "Storefront visitor", status: "escalated", readOnly: false, statusVersion: 3, delivery: "visitor_here", messages: [], ...over,
});
const footer = (t: StorefrontThread) => renderToStaticMarkup(<StorefrontFooter thread={t} role="editor" store={createComposerStore()} />);

describe("waitsForDecision", () => {
  it("only an explicit true on an escalated chat counts", () => {
    expect(waitsForDecision(thread({ waitsForDecision: true }))).toBe(true);
    expect(waitsForDecision(thread())).toBe(false);
    expect(waitsForDecision(thread({ waitsForDecision: true, status: "active" }))).toBe(false);
  });
  it("the footer says the assistant still answers, keeps the reply box, and offers no Resume", () => {
    const html = footer(thread({ waitsForDecision: true }));
    expect(html).toContain("The assistant is still answering. This order request waits for your decision.");
    expect(html).toContain('data-testid="storefront-composer"');
    expect(html).not.toContain("Resume the assistant");
  });
  it("absent (an older api): the footer is as before, with Resume and no note", () => {
    const html = footer(thread());
    expect(html).toContain("Resume the assistant");
    expect(html).not.toContain("still answering");
  });
  it("the pill says Needs you, not With a human, while only the request waits", () => {
    expect(renderToStaticMarkup(<StatusPill status="escalated" waitsForDecision />)).toContain("Needs you");
    expect(renderToStaticMarkup(<StatusPill status="escalated" />)).toContain("With a human");
    expect(renderToStaticMarkup(<StatusPill status="escalated" waitsForDecision state="done" />)).toContain("Done");
  });
});
