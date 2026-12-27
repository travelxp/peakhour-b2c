// @vitest-environment jsdom
/** The saved replies sheet: Write 2 more wordings is a priced press that fills two wordings to edit, and saves nothing. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const api = vi.hoisted(() => ({ wordings: vi.fn(), update: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/api/comments", () => ({ commentsApi: { wordings: api.wordings } }));
vi.mock("@/lib/api/saved-replies", () => ({ savedRepliesApi: { update: api.update, create: api.create } }));
vi.mock("@/components/dashboard/action-cost", () => ({ useActionCost: () => ({ state: "ready", peaks: 30 }) }));
vi.mock("@/lib/content-console", () => ({ consolePriceOf: () => 30 }));
vi.mock("@/components/console/price-button", () => ({ PriceButton: ({ price, children, ...p }: { price: number; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...p} data-price={price}>{children}</button> }));
vi.mock("@/components/ui/sheet", () => ({ Sheet: ({ children, open }: { children: React.ReactNode; open: boolean }) => (open ? <div>{children}</div> : null), SheetContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, SheetHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, SheetTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>, SheetDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p> }));
import { SavedRepliesSheet } from "./saved-replies-sheet";

const reply = { id: "s1", title: "Where we deliver", body: "Yes {first name}, we deliver to {city}.", usageCount: 2, similarMode: "off", status: "active" };
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  api.wordings.mockReset(); api.update.mockReset(); api.create.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
const click = async (b: HTMLElement) => { await act(async () => { b.click(); }); await act(async () => { await new Promise((r) => setTimeout(r, 10)); }); };
const open = async () => {
  await act(async () => { root.render(<QueryClientProvider client={new QueryClient()}><SavedRepliesSheet open onOpenChange={() => {}} replies={[reply as never]} loading={false} failed={false} canChooseSelf={false} onRetry={() => {}} /></QueryClientProvider>); });
  await click(btn("Edit")!);
};

describe("Write 2 more wordings", () => {
  it("shows its price, charges nothing until pressed, then fills two wordings and saves nothing", async () => {
    api.wordings.mockResolvedValue({ wordings: ["Hi {first name}, {city} is fine.", "Sure {first name}: {city} works."] });
    await open();
    const b = btn("Write 2 more wordings")!;
    expect(b.getAttribute("data-price")).toBe("30");
    expect(api.wordings).not.toHaveBeenCalled();
    await click(b);
    expect(api.wordings).toHaveBeenCalledWith("Yes {first name}, we deliver to {city}.", expect.objectContaining({ "Idempotency-Key": expect.stringMatching(/^click-/) }));
    const boxes = [...document.querySelectorAll("textarea")].map((t) => t.value);
    expect(boxes).toEqual(["Yes {first name}, we deliver to {city}.", "Hi {first name}, {city} is fine.", "Sure {first name}: {city} works."]);
    expect(api.update).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
  });
  it("says so and keeps what was there when it fails", async () => {
    api.wordings.mockRejectedValue(new Error("503"));
    await open();
    await click(btn("Write 2 more wordings")!);
    expect(document.body.textContent).toContain("Couldn't write more wordings just now");
    expect(document.querySelectorAll("textarea")).toHaveLength(1);
  });
  it("is not offered when the reply already has more than two wordings", async () => {
    await act(async () => { root.render(<QueryClientProvider client={new QueryClient()}><SavedRepliesSheet open onOpenChange={() => {}} replies={[{ ...reply, bodies: ["a", "b", "c"] } as never]} loading={false} failed={false} canChooseSelf={false} onRetry={() => {}} /></QueryClientProvider>); });
    await click(btn("Edit")!);
    expect(btn("Write 2 more wordings")).toBeUndefined();
  });
});
