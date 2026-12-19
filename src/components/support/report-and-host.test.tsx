// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, lazy, Suspense } from "react";

/** "Report this" on every error box, the Help button, and the host that opens Raise a ticket only when asked. */
const opened = vi.hoisted(() => ({ requests: [] as unknown[] }));

vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<{ default: React.ComponentType<never> }>) => {
    const C = lazy(loader as never) as React.ComponentType<object>;
    return (p: object) => (
      <Suspense fallback={null}>
        <C {...p} />
      </Suspense>
    );
  },
}));
vi.mock("./raise-ticket-dialog", () => ({
  default: (p: { request: unknown }) => {
    opened.requests.push(p.request);
    return <div role="dialog">Raise a ticket</div>;
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { ErrorState } = await import("@/components/console/page-states");
const { QueryError } = await import("@/components/dashboard/query-error");
const { PillarError } = await import("@/components/dashboard/pillar-error");
const { ErrorFallback } = await import("@/components/molecules/error-fallback");
const { HelpButton } = await import("@/components/dashboard/console-header");
const { RaiseTicketHost } = await import("./raise-ticket-host");

let host: HTMLDivElement;
let root: Root;
const events: Array<CustomEvent> = [];
const listener = (e: Event) => void events.push(e as CustomEvent);
const render = (ui: React.ReactNode) => act(async () => root.render(ui));
const press = (label: string | RegExp) => {
  const b = [...host.querySelectorAll("button")].find((x) => (typeof label === "string" ? x.textContent?.trim() === label : label.test(x.textContent ?? "")));
  expect(b, `button ${String(label)}`).toBeTruthy();
  return act(async () => void b!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
};

beforeEach(() => {
  events.length = 0;
  opened.requests.length = 0;
  window.addEventListener("ph:open-feedback", listener);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  window.removeEventListener("ph:open-feedback", listener);
  await act(async () => root.unmount());
  host.remove();
});

describe("Report this", () => {
  it("ErrorState carries it and opens Raise a ticket as a problem with the error's words", async () => {
    await render(<ErrorState what="your orders" reason="Shopify didn't answer." onRetry={() => {}} />);
    await press("Report this");
    expect(events).toHaveLength(1);
    expect(events[0]!.detail).toEqual({ kind: "bug", error: { message: "Couldn't load your orders. Shopify didn't answer." } });
  });
  it("ErrorState outside the Console can leave it out", async () => {
    await render(<ErrorState what="the queue" report={false} />);
    expect(host.textContent).not.toContain("Report this");
  });
  it("QueryError carries it, but not the offline strip, which fixes itself", async () => {
    await render(<QueryError what="your tickets" onRetry={() => {}} />);
    await press("Report this");
    expect(events[0]!.detail).toMatchObject({ kind: "bug", error: { message: "We couldn't load your tickets" } });
    await render(<QueryError what="your tickets" kind="offline" />);
    expect(host.textContent).not.toContain("Report this");
  });
  it("PillarError sends the error's message and its digest as its own field, never as a request number", async () => {
    const error = Object.assign(new Error("Cannot read properties of undefined"), { digest: "d-123" });
    await render(<PillarError href="/dashboard/commerce" error={error} reset={() => {}} />);
    await press("Report this");
    expect(events[0]!.detail).toEqual({ kind: "bug", error: { message: "Cannot read properties of undefined", digest: "d-123" } });
  });
  it("ErrorFallback shows it only when asked (the Console's own boundary), not on public pages", async () => {
    await render(<ErrorFallback error={new Error("x")} />);
    expect(host.textContent).not.toContain("Report this");
    await render(<ErrorFallback error={new Error("x")} reportable />);
    expect(host.textContent).toContain("Report this");
  });
});

describe("the Help button and the host", () => {
  it("Help opens Raise a ticket and the dialog is not in the page until then", async () => {
    const Help = HelpButton;
    await render(
      <>
        <Help />
        <RaiseTicketHost />
      </>,
    );
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(opened.requests).toHaveLength(0);
    expect(host.querySelector('button[aria-label="Help: raise a ticket or ask"]')?.textContent).toBe("Help");
    await press(/Help/);
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(host.querySelector('[role="dialog"]')).toBeTruthy();
    expect(opened.requests[0]).toMatchObject({ n: 1 });
  });
  it("each ask restarts the dialog with its own kind and error", async () => {
    await render(<RaiseTicketHost />);
    const { openFeedback } = await import("@/lib/dashboard-events");
    await act(async () => openFeedback({ kind: "question" }));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    await act(async () => openFeedback({ kind: "bug", error: { message: "Boom", requestId: "r1" } }));
    expect(opened.requests.at(-1)).toMatchObject({ n: 2, kind: "bug", error: { message: "Boom", requestId: "r1" } });
    expect(opened.requests[0]).toMatchObject({ n: 1, kind: "question" });
  });
  it("a click event handed to openFeedback opens it plain", async () => {
    await render(<RaiseTicketHost />);
    const { openFeedback } = await import("@/lib/dashboard-events");
    await act(async () => openFeedback(new MouseEvent("click") as never));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(opened.requests[0]).toEqual({ n: 1 });
  });
});
