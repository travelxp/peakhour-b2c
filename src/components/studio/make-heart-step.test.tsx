// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { PreviewView } from "@/lib/api/creative-studio";

let query: Record<string, unknown> = {};
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/hooks/use-studio-flow", () => ({ useCreative: () => query }));
vi.mock("@/components/shared/media-image", () => ({ MediaImage: ({ alt }: { alt: string }) => <img alt={alt} /> }));

const { HeartStepPreviews, heartable, openAllLabel } = await import("./make-heart-step");

const pv = (over: Partial<PreviewView> = {}): PreviewView => ({ id: "a", index: 0, state: "ready", imageUrl: "https://x/a.jpg", thumbUrl: "https://x/a-t.jpg", liked: false, headline: "Hamper on banana leaf", ...over }) as PreviewView;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const show = (id = "c1") => act(() => root.render(<HeartStepPreviews creativeId={id} />));

describe("Make step 3: the previews of the picked idea", () => {
  it("shows each finished preview with Hearted or Not kept, how many are kept, and Open all N to the previews page", () => {
    query = { isPending: false, isError: false, data: { previews: [pv({ id: "1", liked: true }), pv({ id: "2", liked: true, headline: "From above" }), pv({ id: "3", liked: true, headline: "Ribbon" }), pv({ id: "4", liked: false, headline: "Close-up" })] } };
    show("c1");
    expect(host.textContent).toContain("3 of 4 kept");
    expect(host.textContent?.match(/Hearted/g)?.length).toBe(3);
    expect(host.textContent?.match(/Not kept/g)?.length).toBe(1);
    const open = [...host.querySelectorAll("a")].find((a) => a.textContent === "Open all 4");
    expect(open?.getAttribute("href")).toBe("/dashboard/studio/c/c1");
  });
  it("a preview still being made is not a tile, and is said", () => {
    query = { isPending: false, isError: false, data: { previews: [pv({ id: "1", liked: true }), pv({ id: "2", state: "rendering", thumbUrl: null, imageUrl: null })] } };
    show();
    expect(host.querySelectorAll("li").length).toBe(1);
    expect(heartable([pv({ state: "dropped" }), pv({ state: "rendering" })])).toEqual([]);
  });
  it("only still-being-made previews say so; none at all says to make some", () => {
    query = { isPending: false, isError: false, data: { previews: [pv({ state: "rendering", thumbUrl: null, imageUrl: null })] } };
    show();
    expect(host.textContent).toContain("1 preview is still being made.");
    query = { isPending: false, isError: false, data: { previews: [] } };
    show();
    expect(host.textContent).toContain("No finished previews yet");
  });
  it("loading and a failed read are not 'nothing here'", () => {
    query = { isPending: true, isError: false, data: undefined };
    show();
    expect(host.textContent).not.toContain("No finished previews yet");
    query = { isPending: false, isError: true, data: undefined, refetch: vi.fn() };
    show();
    expect(host.textContent).toMatch(/Couldn.t load|try again/i);
    expect(host.textContent).not.toContain("No finished previews yet");
  });
  it("the label", () => expect(openAllLabel(4)).toBe("Open all 4"));
});

describe("MAKE3 round 2: Open all counts every preview that was made", () => {
  it("counts the finished and the still-rendering ones, never the dropped", () => {
    query = { isPending: false, isError: false, data: { previews: [pv({ id: "1", liked: true }), pv({ id: "2" }), pv({ id: "3", state: "rendering", thumbUrl: null, imageUrl: null }), pv({ id: "4", state: "dropped", thumbUrl: null, imageUrl: null })] } };
    show("c1");
    expect([...host.querySelectorAll("a")].map((a) => a.textContent)).toContain("Open all 3");
    expect(host.textContent).toContain("1 of 2 kept");
  });
  it("the note is its own module, so the previews step loads apart from it", async () => {
    const { readFileSync } = await import("node:fs");
    const page = readFileSync("src/components/studio/make-page.tsx", "utf8");
    expect(page).not.toMatch(/import \{[^}]*\} from "@\/components\/studio\/make-heart-step"/);
    expect(page).toContain("make-heart-note");
    expect(readFileSync("src/components/studio/make-heart-step.tsx", "utf8")).not.toContain("HeartStepNote");
  });
});

describe("MAKE3 round 3: final states and Open all", () => {
  const states = ["finalizing", "final_ready", "final_blocked", "final_failed"] as const;
  it("a preview that went on to a final is a kept tile marked Final, not 'Not kept'", () => {
    query = { isPending: false, isError: false, data: { previews: [pv({ id: "1", liked: true }), ...states.map((state, i) => pv({ id: `f${i}`, state, liked: false }))] } };
    show();
    expect(host.querySelectorAll("li").length).toBe(5);
    expect(host.textContent?.match(/Final/g)?.length).toBe(4);
    expect(host.textContent).not.toContain("Not kept");
    expect(host.textContent).toContain("5 of 5 kept");
    expect(heartable(states.map((state) => pv({ state })))).toHaveLength(4);
  });
  it("Open all counts only the previews that produced a picture (rendering, ready, shortlisted, final*), never failed, skipped or dropped", () => {
    const none = { thumbUrl: null, imageUrl: null };
    query = { isPending: false, isError: false, data: { previews: [pv({ id: "1" }), pv({ id: "2", state: "shortlisted", liked: true }), pv({ id: "3", state: "rendering", ...none }), pv({ id: "4", state: "final_ready" }), pv({ id: "5", state: "failed", ...none }), pv({ id: "6", state: "skipped", ...none }), pv({ id: "7", state: "dropped", ...none })] } };
    show();
    expect([...host.querySelectorAll("a")].map((a) => a.textContent)).toContain("Open all 4");
  });
});
