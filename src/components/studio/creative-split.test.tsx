import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: () => {} }) }));
vi.mock("@/components/studio/approval-send", () => ({ ApprovalSendSheet: () => null }));

const { BriefSummary, CreativeList, CreativeMore, PreviewDetail, previewName, stepLabels } = await import("./creative-split");
import type { CreativeView, FinalRow, PreviewView } from "@/lib/api/creative-studio";

const noop = () => {};
const preview = (id: string, over: Partial<PreviewView> = {}): PreviewView =>
  ({
    id,
    index: 0,
    state: "ready",
    imageUrl: `https://cdn.example/${id}.jpg`,
    thumbUrl: `https://cdn.example/${id}-t.jpg`,
    width: 768,
    height: 960,
    headline: `Headline ${id}`,
    offer: null,
    cta: null,
    productId: "p1",
    productTitle: "Christmas hamper",
    safety: null,
    layoutVersion: 0,
    liked: false,
    lapsedBecause: null,
    wordingOptions: [],
    chosenOption: 0,
    canUndo: false,
    productCrop: null,
    headlineBackdrop: null,
    ...over,
  }) as PreviewView;
const finalRow = (id: string, previewId: string, state: FinalRow["state"] = "ready"): FinalRow => ({ id, previewId, state, width: 2048, height: 2560, match: { passed: true } });

describe("the creative page's parts (studio-creative)", () => {
  it("steps are named Brief, Previews, Final, Post, with counts only where there is one", () => {
    expect(stepLabels({ toLookAt: 3, finalsReady: 1 })).toEqual(["Brief", "Previews · 3 to look at", "Final · 1 ready", "Post · waits for your OK"]);
    expect(stepLabels({ toLookAt: 0, finalsReady: 0 })).toEqual(["Brief", "Previews", "Final", "Post · waits for your OK"]);
  });

  it("a preview is called by its headline, else its product, else its number", () => {
    expect(previewName(preview("a"), 5)).toBe("Headline a");
    expect(previewName(preview("a", { headline: " " }), 5)).toBe("Christmas hamper");
    expect(previewName(preview("a", { headline: null, productTitle: null }), 5)).toBe("Preview 5");
  });

  it("the list shows previews with their number, the one being made, the finals and what was put aside", () => {
    const ps = [preview("a", { liked: true }), preview("b"), preview("c", { state: "rendering", thumbUrl: null, imageUrl: null })];
    const html = renderToStaticMarkup(<CreativeList previews={ps} waiting={1} total={4} finals={[finalRow("f1", "a")]} earlier={[preview("z", { state: "skipped" })]} selectedId="b" onSelect={noop} />);
    expect(html).toContain('aria-label="Pictures for this post"');
    expect(html).toContain("2 of 4 ready");
    expect(html).toContain("Preview 1 · Christmas hamper");
    expect(html).toContain('aria-current="true"');
    expect(html).toContain("Being made · usually under a minute");
    expect(html).toContain("Final ready");
    expect(html).toContain("1 earlier preview put aside");
    // the one still being made cannot be opened
    expect(html).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*A new preview/);
    // one numbering: the two that came through are 1 and 2, the tile still being made has no number
    expect(html).toContain("Preview 2 · Christmas hamper");
    expect(html).not.toContain("Preview 3");
  });

  const detail = (over: Partial<Parameters<typeof PreviewDetail>[0]> = {}) =>
    renderToStaticMarkup(
      <PreviewDetail preview={preview("a")} number={5} alt="Preview 5" canMake final="on" finalQuote={{ state: "quote", peaks: 152 }} pending={false} onMakeFinal={noop} onHeart={noop} onSkip={noop} onLook={noop} {...over} />,
    );

  it("the open picture has Make this final with its price, Keep it free, Not for me free and Look closely", () => {
    const html = detail();
    expect(html).toContain("Make this final");
    expect(html).toContain("150 Peaks"); // 152 is shown to the nearest 5
    expect(html).toContain("Keep it");
    expect(html).toContain("Not for me");
    expect(html).toContain("Look closely");
    expect(html).toContain("Preview, not final yet");
    expect(html).toContain("If it doesn&#x27;t match this preview we don&#x27;t show it and you pay nothing.");
    expect(html).not.toMatch(/[₹£$€]/);
  });

  it("with no price yet the button is off and says working it out; while final is off it shows no figure", () => {
    const loading = detail({ finalQuote: { state: "loading" } });
    expect(loading).toMatch(/disabled[^>]*>Make this final/);
    expect(loading).toContain("Working out what this costs");
    const soon = detail({ final: "coming_soon" });
    expect(soon).toContain("Making a final opens soon");
    expect(soon).not.toContain("150");
  });

  it("a viewer can look but not change; a kept preview says so", () => {
    const html = detail({ canMake: false, preview: preview("a", { liked: true }) });
    expect(html).toMatch(/disabled[^>]*>Make this final/);
    expect(html).toContain(">Kept");
    expect(html).toContain('aria-pressed="true"');
    // the list's heart is decoration; the word is for a screen reader
    const list = renderToStaticMarkup(<CreativeList previews={[preview("a", { liked: true })]} waiting={0} total={1} finals={[]} earlier={[]} selectedId="a" onSelect={() => {}} />);
    expect(list).toContain('<span aria-hidden="true">♥ </span>');
    expect(list).toContain('<span class="sr-only">Kept</span>');
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Look closely/);
  });

  it("the brief block is read only, names the products and does not claim the products can change", () => {
    const view = { id: "c1", kind: "image", languages: ["English"], brief: { productIds: ["p1"], line: "A first look", scene: "Warm morning light", language: "en", format: "feed", noAiPeople: true, photoMediaIds: [], count: 4 } } as unknown as CreativeView;
    const html = renderToStaticMarkup(<BriefSummary view={view} productNames={["Christmas hamper"]} editHref="/dashboard/studio/new?c=c1" />);
    expect(html).toContain("Step 1: the brief it was made from");
    expect(html).toContain("Warm morning light");
    expect(html).toContain("Square post");
    expect(html).toContain("Products can&#x27;t change once previews exist");
    expect(html).toContain('href="/dashboard/studio/new?c=c1"');
    expect(html).not.toContain("<input");
  });

  it("More is for everyone: the approval link, the earlier looks, new version, put away and delete; a viewer's buttons are off", () => {
    const view = { id: "c1", kind: "image" } as unknown as CreativeView;
    const html = renderToStaticMarkup(<CreativeMore view={view} previews={[preview("a")]} canMake={false} onHistory={noop} />);
    expect(html).toContain("Ask someone to approve a picture");
    expect(html).toContain("Earlier looks");
    expect(html).toContain("Make a new version");
    expect(html).toContain("Put it away");
    expect(html).toContain("Delete it");
    expect(html).toContain("Ask an editor to do this.");
    for (const label of ["New version", "Put away", "Delete…"]) expect(html).toMatch(new RegExp(`disabled[^>]*>${label}`));
    expect(html).not.toMatch(/Pro tools/);
  });
});
