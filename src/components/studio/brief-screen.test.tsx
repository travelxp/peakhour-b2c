// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { ApiError } from "@/lib/api";

/**
 * The plan screen's own rules (SM-B): a plan with no product saves on its own, a no-product refusal gets its own card, the price is asked of the plan as
 * saved, and the description box takes the focus only when asked. The api hooks and the view are stubbed; the view hands its props to `last`.
 */
type Props = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let last: Props = {};
let pickerProps: Props = {};
const create = vi.fn();
const patch = vi.fn();
const discard = vi.fn();
const quoteCalls: unknown[][] = [];
const pressCalls: unknown[] = [];
const push = vi.fn();
const discardUnstarted = vi.fn();
let pressGate: Promise<void> | undefined;
let wholeCap = "on";
let previewsCap = "on";
let noAiDefault = false;
let quoteNotReleased = false;
let quoteValue: Props | undefined;
let tabQuoteValues: Record<number, Props | undefined> | undefined;
let pressError: unknown;
let images: Props = {};
let referenceCap = "on";
let availLoading = false;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchStr),
  usePathname: () => "/dashboard/studio",
  useRouter: () => ({ push, replace: vi.fn() }),
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: brandKitData }) }));
let searchStr = "";
let savedCreative: Props | undefined;
let drive: Props = {};
vi.mock("@/components/drive/drive-picker", () => ({
  DrivePicker: (p: Props) => {
    drive = p;
    return null;
  },
}));
let memoryData: Props | undefined;
let brandKitData: Props | undefined;
vi.mock("@/hooks/use-studio-memory", () => ({ useMemory: () => ({ data: memoryData }) }));
vi.mock("@/components/studio/studio-quote", () => ({ usePeaksLeft: () => 100 }));
vi.mock("@/components/studio/product-picker", () => ({
  ProductPicker: (p: Props) => {
    pickerProps = p;
    return null;
  },
}));
vi.mock("@/components/studio/brief-view", () => ({
  BriefView: (p: Props) => {
    last = p;
    return (
      <>
        <textarea data-field="scene" value={p.scene} onChange={(e) => p.onScene(e.target.value)} />
        {p.scratch?.pickReference("pick")}
      </>
    );
  },
}));
const readCreative = vi.fn();
vi.mock("@/lib/api/creative-studio", async (orig) => ({ ...(await orig<object>()), studioApi: { creative: (id: string) => readCreative(id) } }));
vi.mock("@/hooks/use-studio", () => ({
  usePostIdeas: () => ({ data: undefined, errorUpdatedAt: 0 }),
  useStudioAvailability: () => ({ loading: availLoading, capabilities: { previews: previewsCap, textAds: "on", reference: referenceCap, wholePicture: wholeCap }, settings: { noAiPeople: noAiDefault } }),
  useStudioPrefs: () => ({ proTools: false }),
}));
vi.mock("@/hooks/use-studio-flow", () => ({
  useCreateBrief: () => ({ mutateAsync: create }),
  useDiscardBrief: () => ({ mutate: discard }),
  usePatchBrief: () => ({ mutateAsync: patch }),
  usePress: () => ({ mutateAsync: async (a: unknown) => { pressCalls.push(a); await pressGate; if (pressError) throw pressError; }, isPending: false }),
  useDiscardUnstarted: () => ({ mutateAsync: discardUnstarted }),
  useUnsavedPreviewsQuote: (count: number, enabled: boolean) => ({ quote: enabled ? { main: { token: `unsaved-${count}`, peaks: count * 60, expiresAt: Date.now() + 15 * 60_000 }, cutout: null, totalPeaks: count * 60 } : undefined, loading: false, unavailable: false, notReleased: false, refetch: vi.fn() }),
  usePressQuote: (...a: unknown[]) => {
    quoteCalls.push(a);
    return { quote: tabQuoteValues ? tabQuoteValues[a[2] as number] : quoteValue, loading: false, unavailable: true, notReleased: quoteNotReleased, refetch: vi.fn() };
  },
  useProductImages: () => images,
  useStudioAbilities: () => ({ canMake: true }),
  useCreative: () => ({ data: savedCreative, error: null, errorUpdatedAt: 0, refetch: vi.fn() }),
  useConnectedChannels: () => ({ data: [], isError: false, refetch: vi.fn() }),
}));

const { BriefScreen, refusedReference } = await import("./brief-screen");

let root: Root;
let host: HTMLDivElement;
const render = async (props: Props = {}) => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<BriefScreen free {...props} />));
};
const type = async (scene: string) => await act(async () => void last.onScene(scene));
const settle = async () => await act(async () => void (await vi.advanceTimersByTimeAsync(900)));
const created = { creativeId: "c1", brief: { productIds: [] }, warnings: [] };

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  last = {};
  pickerProps = {};
  drive = {};
  referenceCap = "on";
  availLoading = false;
  searchStr = "";
  savedCreative = undefined;
  memoryData = undefined;
  brandKitData = undefined;
  quoteCalls.length = 0;
  pressCalls.length = 0;
  push.mockReset();
  pressGate = undefined;
  readCreative.mockReset().mockResolvedValue({ status: "brief" });
  discardUnstarted.mockReset().mockResolvedValue(true);
  wholeCap = "on";
  previewsCap = "on";
  noAiDefault = false;
  quoteNotReleased = false;
  quoteValue = undefined;
  tabQuoteValues = undefined;
  pressError = undefined;
  images = { products: [], data: { pages: [] }, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn() };
  create.mockReset().mockResolvedValue(created);
  discard.mockReset();
  patch.mockReset().mockResolvedValue({ brief: {}, warnings: [] });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("a plan with no product saves on its own", () => {
  it("even when the Library has more pages of photos", async () => {
    images = { ...images, hasNextPage: true };
    await render();
    await type("A wooden table in morning light");
    await settle();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]![0]).toMatchObject({ productIds: [], scene: "A wooden table in morning light" });
  });
  it("even when the Library's photos could not be read", async () => {
    images = { products: [], data: undefined, isError: true, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn() };
    await render();
    await type("A table");
    await settle();
    expect(create).toHaveBeenCalledTimes(1);
  });
  it("★a product picked with a linked photo (not in the store's photo list) is made with that photo, never blocked", async () => {
    await render();
    await act(async () => pickerProps.onChange?.(["p9"], [{ id: "p9", title: "Lamp", photo: { mediaId: "m9", url: "https://x/9.jpg" } }]));
    await settle();
    expect(last.block ?? null).toBeNull();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ productIds: ["p9"], photoMediaIds: ["m9"] }));
    expect(last.products[0]).toEqual(expect.objectContaining({ hasPhoto: true, photoUrl: "https://x/9.jpg" }));
  });
  it("a product already on the plan keeps the Library photo it had when the picker is used again", async () => {
    images = { ...images, products: [{ id: "p1", title: "Saree", photo: { mediaId: "lib1", url: "https://x/lib.jpg" } }] };
    await render();
    await act(async () => pickerProps.onChange?.(["p1"], [{ id: "p1", title: "Saree" }]));
    await act(async () => pickerProps.onChange?.(["p1"], [{ id: "p1", title: "Saree", photo: { mediaId: "other", url: "https://x/other.jpg" } }]));
    await settle();
    expect(last.products[0].photoUrl).toBe("https://x/lib.jpg");
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ photoMediaIds: ["lib1"] }));
  });
  it("a plan with a product still waits for the photo lookup", async () => {
    images = { ...images, data: undefined };
    await render();
    await act(async () => pickerProps.onChange?.(["p1"], [{ id: "p1", title: "Saree" }]));
    await type("A table");
    await settle();
    expect(create).not.toHaveBeenCalled();
  });
  it("says nothing is saved until it says something", async () => {
    await render();
    await settle();
    expect(create).not.toHaveBeenCalled();
  });
});

describe("a Content Plan idea fills in the description", () => {
  const planIdea = (over: Props = {}) => ({ id: "x1", title: "Christmas hamper teaser", summary: "A first look at this year's hamper", channels: ["instagram"], targetDate: null, made: { plans: 0, keptPreviews: 0, hasFinal: false }, ...over });
  it("★looking at it saves nothing, and the price is already on the button; another count or shape still saves nothing", async () => {
    await render({ free: false, planIdea: planIdea() });
    expect(last.scene).toBe("A first look at this year's hamper");
    expect(last.block).toBeNull();
    await settle();
    expect(last.quote).toMatchObject({ state: "quote", peaks: 240 });
    expect(last.saving).toBe(false);
    await act(async () => void last.onCount(6));
    await act(async () => void last.onFormat("story"));
    await settle();
    expect(last.quote).toMatchObject({ state: "quote", peaks: 360 });
    expect(create).not.toHaveBeenCalled();
  });
  it("★the press saves the plan once, then makes it with the price that was shown", async () => {
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onCount(2));
    await act(async () => void last.onMake());
    await settle();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]![0]).toMatchObject({ ideaId: "x1", ideaKind: "plan", productIds: [], count: 2, scene: "A first look at this year's hamper" });
    expect(pressCalls).toEqual([{ id: "c1", kind: "previews", count: 2, receipts: { main: "unsaved-2" } }]);
    expect(patch).not.toHaveBeenCalled();
  });
  it("a save that fails on the press makes nothing and says so; Try again beside it presses again", async () => {
    create.mockRejectedValueOnce(new Error("offline"));
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    expect(pressCalls).toEqual([]);
    expect(last.saveFailed).toBe(true);
    await act(async () => void last.onRetrySave());
    expect(pressCalls).toHaveLength(1);
    expect(last.saveFailed).toBe(false);
  });
  it("★a press that got no answer keeps its plan, and Try again sends the price that was shown", async () => {
    pressError = new Error("offline");
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    expect(last.quote).toMatchObject({ state: "quote", peaks: 240 });
    await act(async () => void last.onRetry());
    expect(create).toHaveBeenCalledTimes(1);
    expect(discardUnstarted).not.toHaveBeenCalled();
    expect(pressCalls.map((c) => (c as Props).receipts)).toEqual([{ main: "unsaved-4" }, { main: "unsaved-4" }]);
    // the retry is answered "no" (nothing had started): the plan is put away
    pressError = new ApiError("STUDIO_CAP_REACHED", "limit", 409);
    await act(async () => void last.onRetry());
    expect(discardUnstarted).toHaveBeenCalledWith("c1");
  });
  it("after a lost answer, 'already running' may be that press: the plan stays", async () => {
    pressError = new Error("offline");
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    pressError = new ApiError("ACT_ALREADY_RUNNING", "running", 409);
    await act(async () => void last.onRetry());
    expect(discardUnstarted).not.toHaveBeenCalled();
  });
  it.each([["making_previews"], ["previews_ready"]])("★Try again after a lost answer opens a plan that did start (%s): never a second paid press", async (status) => {
    pressError = new Error("offline");
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    readCreative.mockResolvedValue({ status });
    await act(async () => void last.onRetry());
    expect(pressCalls).toHaveLength(1);
    expect(push).toHaveBeenCalledWith("/dashboard/studio/c/c1");
  });
  it("after a lost answer, a plan that can't be read is not pressed", async () => {
    pressError = new Error("offline");
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    readCreative.mockRejectedValue(new Error("offline"));
    await act(async () => void last.onRetry());
    expect(pressCalls).toHaveLength(1);
    expect(last.refusal.text).not.toMatch(/weren't charged/);
  });
  it("★a press that worked leaves the button off while its page opens", async () => {
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    expect(push).toHaveBeenCalledWith("/dashboard/studio/c/c1");
    expect(last.saving).toBe(true);
    expect(last.quote.state).not.toBe("quote");
  });
  it("★leaving while a lost press is being checked presses nothing", async () => {
    pressError = new Error("offline");
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    expect(last.refusal.text).not.toMatch(/weren't charged/);
    let read!: (v: unknown) => void;
    readCreative.mockReturnValue(new Promise((r) => (read = r)));
    await act(async () => void last.onRetry());
    await act(async () => root.render(<p />));
    await act(async () => read({ status: "brief" }));
    expect(pressCalls).toHaveLength(1);
  });
  it("an edit to a plan that was already put away starts a new one", async () => {
    pressError = new ApiError("CREDITS_EXHAUSTED", "Not enough Peaks", 402);
    discardUnstarted.mockRejectedValue(new Error("offline"));
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    patch.mockRejectedValueOnce(new ApiError("NOT_FOUND", "gone", 404));
    await type("Jars");
    await settle();
    await settle();
    expect(create).toHaveBeenCalledTimes(2);
    expect(last.saveFailed).toBe(false);
  });
  it.each([["PARSE_ERROR", 504], ["INTERNAL", 500]])("★a gateway page or a server error (%s) is a lost answer: the plan is never deleted on it", async (code, status) => {
    pressError = new ApiError(code, "x", status);
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    expect(discardUnstarted).not.toHaveBeenCalled();
  });
  it("★Try again beside a failed autosave never makes previews, even after the edit is undone", async () => {
    create.mockRejectedValueOnce(new Error("offline"));
    await render({ free: false, planIdea: planIdea() });
    await type("Jars");
    await settle();
    expect(last.saveFailed).toBe(true);
    await type("A first look at this year's hamper");
    expect(last.saveFailed).toBe(false);
    await act(async () => void last.onRetrySave());
    await settle();
    expect(pressCalls).toEqual([]);
    expect(create).toHaveBeenCalledTimes(1);
  });
  it("the price kept from a first press is not shown once its receipt has lapsed", async () => {
    pressError = new Error("offline");
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    await act(async () => void (await vi.advanceTimersByTimeAsync(15 * 60_000)));
    await act(async () => void last.onCount(4));
    expect(last.quote.state).not.toBe("quote");
    await act(async () => void last.onRetry());
    expect(pressCalls).toHaveLength(1);
  });
  it("★leaving the idea while its plan is being saved makes nothing and puts the plan away", async () => {
    let saved!: (v: unknown) => void;
    create.mockReturnValueOnce(new Promise((r) => (saved = r)));
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    await act(async () => root.render(<p />));
    await act(async () => saved(created));
    expect(pressCalls).toEqual([]);
    expect(discardUnstarted).toHaveBeenCalledWith("c1");
  });
  it("★an edit made while the press is being refused is saved as a new plan, not to the one put away", async () => {
    let answer!: () => void;
    pressGate = new Promise((r) => (answer = r));
    pressError = new ApiError("ACT_ALREADY_RUNNING", "another picture is being made", 409);
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    await type("Jars on a banana leaf");
    await settle();
    expect(patch).not.toHaveBeenCalled();
    await act(async () => answer());
    await settle();
    expect(discardUnstarted).toHaveBeenCalledWith("c1");
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1]![0]).toMatchObject({ scene: "Jars on a banana leaf" });
    expect(patch).not.toHaveBeenCalled();
  });
  it("★a press refused before it started puts its plan away and saves nothing more", async () => {
    pressError = new ApiError("CREDITS_EXHAUSTED", "Not enough Peaks", 402);
    await render({ free: false, planIdea: planIdea() });
    await act(async () => void last.onMake());
    await settle();
    expect(discardUnstarted).toHaveBeenCalledWith("c1");
    expect(last.refusal.code).toBe("CREDITS_EXHAUSTED");
    expect(create).toHaveBeenCalledTimes(1);
  });
  it("★never presses with no price on screen", async () => {
    await render();
    await type("A wooden table");
    await settle();
    await act(async () => void last.onRetry());
    expect(pressCalls).toEqual([]);
  });
  it("the idea's text changing in Content Plan is not the merchant's edit", async () => {
    await render({ free: false, planIdea: planIdea() });
    await act(async () => root.render(<BriefScreen planIdea={planIdea({ summary: "New words" }) as never} />));
    await settle();
    expect(create).not.toHaveBeenCalled();
  });
  it("an idea not saved yet shows the business's own 'No AI people' setting", async () => {
    noAiDefault = true;
    await render({ free: false, planIdea: planIdea() });
    expect(last.noAiPeople).toBe(true);
  });
  it("the whole-picture step off: the no-product card, no price, nothing saved", async () => {
    wholeCap = "coming_soon";
    await render({ free: false, planIdea: planIdea() });
    await settle();
    expect(last.wholePictureSoon).toBe(true);
    expect(last.quote.state).not.toBe("quote");
    expect(create).not.toHaveBeenCalled();
    await act(async () => void last.onSave());
    expect(last).toMatchObject({ wholePictureSoon: true, planSaved: true });
  });
  it("an idea with no summary starts with its title; a long one is cut to what the api takes", async () => {
    await render({ free: false, planIdea: planIdea({ summary: " " }) });
    expect(last.scene).toBe("Christmas hamper teaser");
    await act(async () => root.unmount());
    host.remove();
    await render({ free: false, planIdea: planIdea({ summary: "a".repeat(300) }) });
    expect(last.scene).toHaveLength(280);
    expect(last.line).toHaveLength(140);
  });
  it("what the merchant types replaces it", async () => {
    await render({ free: false, planIdea: planIdea() });
    await type("Jars on a banana leaf");
    await settle();
    expect(create.mock.calls[0]![0]).toMatchObject({ scene: "Jars on a banana leaf" });
  });
});

describe("a no-product press the api will not take yet", () => {
  it("a refused save shows the whole-picture card, once, and adding a product clears it", async () => {
    create.mockRejectedValue(new ApiError("CREATIVE_NOT_RELEASED", "off", 409));
    await render();
    await type("A table");
    await settle();
    expect(last.wholePictureSoon).toBe(true);
    expect(last.previews).toBe("coming_soon");
    await settle();
    expect(create).toHaveBeenCalledTimes(1); // not retried in a loop
    await act(async () => last.onChangeProducts());
    await act(async () => pickerProps.onChange(["p1"], [{ id: "p1", title: "Saree" }]));
    expect(last.wholePictureSoon).toBe(false);
    expect(last.previews).toBe("on");
  });
  it("a refused quote for a plan with no product shows the same card", async () => {
    quoteNotReleased = true;
    await render();
    expect(last.wholePictureSoon).toBe(true);
    await act(async () => pickerProps.onChange(["p1"], [{ id: "p1", title: "Saree" }]));
    expect(last.wholePictureSoon).toBe(false);
  });
});

describe("the whole-picture card clears when things change", () => {
  const priced = (token: string) => ({ main: { token }, totalPeaks: 5 });
  it("a quote for the plan that comes back priced (the step was switched on later) clears it", async () => {
    pressError = new ApiError("CREATIVE_NOT_RELEASED", "off", 409);
    quoteValue = priced("t1");
    await render();
    await type("A table");
    await settle();
    await act(async () => last.onMake());
    expect(last.wholePictureSoon).toBe(true);
    quoteValue = priced("t2");
    await act(async () => root.render(<BriefScreen free />));
    expect(last.wholePictureSoon).toBe(false);
    expect(last.previews).toBe("on");
  });
  it("adding a product, removing it again, does not bring the old refusal back", async () => {
    create.mockRejectedValue(new ApiError("CREATIVE_NOT_RELEASED", "off", 409));
    await render();
    await type("A table");
    await settle();
    expect(last.wholePictureSoon).toBe(true);
    await act(async () => pickerProps.onChange(["p1"], [{ id: "p1", title: "Saree" }]));
    await act(async () => last.onRemoveProduct("p1"));
    expect(last.wholePictureSoon).toBe(false);
  });
  it("switching the kind clears it", async () => {
    create.mockRejectedValue(new ApiError("CREATIVE_NOT_RELEASED", "off", 409));
    await render();
    await type("A table");
    await settle();
    expect(last.wholePictureSoon).toBe(true);
    await act(async () => last.onKind("words"));
    await act(async () => last.onKind("image"));
    expect(last.wholePictureSoon).toBe(false);
  });
});

describe("the price is asked of the plan as saved", () => {
  it("the quote's key changes with the saved content", async () => {
    await render();
    await type("A table");
    await settle();
    const first = quoteCalls.at(-1)![4];
    expect(first).toEqual(expect.any(String));
    patch.mockResolvedValue({ brief: {}, warnings: [] });
    await type("A chair");
    await settle();
    const second = quoteCalls.at(-1)![4];
    expect(second).toEqual(expect.any(String));
    expect(second).not.toBe(first);
  });
});

describe("the price on the 2 / 4 / 6 tabs", () => {
  // the cut-out is part of the total: a tab reading the previews' own figure would be 30 short
  const priced = (totalPeaks: number) => ({ main: { token: `t${totalPeaks}`, peaks: totalPeaks - 30, expiresAt: Date.now() + 15 * 60_000 }, cutout: null, totalPeaks });

  it("each tab is that count's own quote with the cut-out in it, the chosen one is the button's, and one not read is left out", async () => {
    tabQuoteValues = { 2: priced(178), 4: priced(300) };
    await render();
    await type("A table");
    await settle();
    expect(last.countPrices).toEqual({ 2: 180, 4: 300 });
    expect(last.quote.peaks).toBe(300);
    await act(async () => void last.onCount(2));
    await settle();
    expect(last.countPrices[2]).toBe(180);
    expect(last.quote.peaks).toBe(178);
  });

  it("a plan with a count outside 2 / 4 / 6 has the button's price on its own tab", async () => {
    tabQuoteValues = { 2: priced(120), 3: priced(178) };
    await render();
    await type("A table");
    await settle();
    await act(async () => void last.onCount(3));
    await settle();
    expect(last.countPrices).toEqual({ 2: 120, 3: 180 });
  });

  it("asks every count of the same saved plan, so switching the count does not ask a new one", async () => {
    await render();
    await type("A table");
    await settle();
    const versions = (n: number) => quoteCalls.filter((c) => c[2] === n && c[3]).map((c) => c[4]);
    const before = versions(4).at(-1);
    expect([versions(2).at(-1), versions(6).at(-1)]).toEqual([before, before]);
    await act(async () => void last.onCount(6));
    await settle();
    expect(versions(6).at(-1)).toBe(before);
  });
});

describe("the page's one-shot ask", () => {
  it("a plain open does nothing", async () => {
    await render();
    expect(document.activeElement).not.toBe(host.querySelector('[data-field="scene"]'));
    expect(pickerProps.open).toBe(false);
  });
  it("focusScene focuses the description box once, then says it is done", async () => {
    const done = vi.fn();
    await render({ pendingAction: "focusScene", onActionDone: done });
    expect(document.activeElement).toBe(host.querySelector('[data-field="scene"]'));
    expect(done).toHaveBeenCalledTimes(1);
  });
  it("an ask that is already set when the brief first mounts is done (the first press on A product)", async () => {
    const done = vi.fn();
    await render({ pendingAction: "openPicker", onActionDone: done });
    expect(pickerProps.open).toBe(true);
    expect(done).toHaveBeenCalledTimes(1);
  });
  it("openPicker leaves a plan that already has a product alone; changeProducts always opens", async () => {
    const done = vi.fn();
    await render({ onActionDone: done });
    await act(async () => pickerProps.onChange(["p1"], [{ id: "p1", title: "Saree" }]));
    await act(async () => root.render(<BriefScreen free pendingAction="openPicker" onActionDone={done} />));
    expect(pickerProps.open).toBe(false);
    expect(done).toHaveBeenCalledTimes(1);
    await act(async () => root.render(<BriefScreen free pendingAction="changeProducts" onActionDone={done} />));
    expect(pickerProps.open).toBe(true);
  });
  it("focusScene on a words plan brings the plan back to a picture first, then focuses and finishes once", async () => {
    const done = vi.fn();
    await render();
    await act(async () => last.onKind("words"));
    expect(last.kind).toBe("words");
    await act(async () => root.render(<BriefScreen free pendingAction="focusScene" onActionDone={done} />));
    expect(last.kind).toBe("image");
    expect(document.activeElement).toBe(host.querySelector('[data-field="scene"]'));
    expect(done).toHaveBeenCalledTimes(1);
  });
  it("a remount with no ask does nothing, even if an earlier mount was asked", async () => {
    await render({ pendingAction: "focusScene", onActionDone: vi.fn() });
    await act(async () => root.unmount());
    host.remove();
    (document.activeElement as HTMLElement | null)?.blur();
    await render({ pendingAction: null });
    expect(document.activeElement).not.toBe(host.querySelector('[data-field="scene"]'));
    expect(pickerProps.open).toBe(false);
  });
});

describe("a save the api settled is not 'still saving'", () => {
  it("a refused no-product save leaves the plan unlocked", async () => {
    create.mockRejectedValue(new ApiError("CREATIVE_NOT_RELEASED", "off", 409));
    await render();
    await type("A table");
    await settle();
    expect(last.saving).toBe(false);
  });
  it("BRIEF_EMPTY from the api leaves the plan unlocked and shows no failure", async () => {
    create.mockRejectedValue(new ApiError("VALIDATION_ERROR", "empty", 422, undefined, { reason: "BRIEF_EMPTY" }));
    await render();
    await type("A table");
    await settle();
    expect(last.saving).toBe(false);
    expect(last.saveFailed).toBe(false);
  });
  it("a genuine failure still says so and keeps the plan waiting", async () => {
    create.mockRejectedValue(new ApiError("INTERNAL", "boom", 500));
    await render();
    await type("A table");
    await settle();
    expect(last.saveFailed).toBe(true);
    expect(last.saving).toBe(true);
  });
});

describe("product previews off, pictures with no product on", () => {
  /** ★The 2026-12-28 report: the cut-out step was off (no key on dev) and Start from scratch said "coming soon" though it needs no cut-out. */
  it("a plan with no product can be made; choosing a product says coming soon; removing it opens it again", async () => {
    previewsCap = "coming_soon";
    await render();
    await type("A table");
    await settle();
    expect(last.previews).toBe("on");
    expect(create).toHaveBeenCalledTimes(1);
    await act(async () => pickerProps.onChange(["p1"], [{ id: "p1", title: "Saree" }]));
    expect(last.previews).toBe("coming_soon");
    await act(async () => last.onRemoveProduct("p1"));
    expect(last.previews).toBe("on");
  });
});

describe("review of 2026-12-28", () => {
  /** A searched-for product sits on a later page of the Library: its photo is enough, the other pages are not waited for. */
  it("saves a plan once every chosen product has its photo, though more pages of photos remain", async () => {
    images = { products: [{ id: "p1", title: "Saree", photo: { mediaId: "m1" } }], data: { pages: [] }, hasNextPage: true, isFetchingNextPage: false, fetchNextPage: vi.fn() };
    await render();
    await act(async () => pickerProps.onChange(["p1"], [{ id: "p1", title: "Saree" }]));
    await settle();
    expect(create).toHaveBeenCalledTimes(1);
  });
  it("a refused product press does not keep the no-product plan closed after the product is removed", async () => {
    images = { products: [{ id: "p1", title: "Saree", photo: { mediaId: "m1" } }], data: { pages: [] }, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn() };
    create.mockRejectedValueOnce(new ApiError("CREATIVE_NOT_RELEASED", "off", 409));
    await render();
    await act(async () => pickerProps.onChange(["p1"], [{ id: "p1", title: "Saree" }]));
    await settle();
    expect(last.previews).toBe("coming_soon");
    await act(async () => last.onRemoveProduct("p1"));
    expect(last.previews).toBe("on");
  });
});

describe("products and the picker", () => {
  it("reports the products the plan holds, and a removal flows back", async () => {
    const seen: string[][] = [];
    await render({ onProductsChange: (ids: string[]) => seen.push(ids) });
    await act(async () => pickerProps.onChange(["p1", "p2"], []));
    expect(seen.at(-1)).toEqual(["p1", "p2"]);
    await act(async () => last.onRemoveProduct("p1"));
    expect(seen.at(-1)).toEqual(["p2"]);
  });
});

describe("MAKE3: the reference picker follows capabilities.reference", () => {
  it("on: the view is told so; off: coming soon; while the answer is still being read: unknown (never 'off')", async () => {
    await render({ scratchFields: true });
    expect(last.scratch.referenceState).toBe("on");
    referenceCap = "coming_soon";
    await render({ scratchFields: true });
    expect(last.scratch.referenceState).toBe("coming_soon");
    availLoading = true;
    await render({ scratchFields: true });
    expect(last.scratch.referenceState).toBe("unknown");
  });
});

describe("MAKE3: a reference the api will not take", () => {
  const withReference = async () => {
    await render({ scratchFields: true });
    await act(async () => drive.onSelect?.([{ id: "m1", name: "Rasam.jpg", url: "https://x/m1.jpg" }]));
    await type("A bowl of rasam");
  };
  it("the api's plain words are shown, the reference is left off, and the plan saves again without it", async () => {
    create.mockRejectedValueOnce(new ApiError("CREATIVE_NOT_RELEASED", "Using a reference photo isn't available yet. Describe the look in words for now.", 409, undefined, { reason: "REFERENCE_COMING_SOON" }));
    await withReference();
    await settle();
    expect(create.mock.calls[0]![0]).toMatchObject({ referenceMediaId: "m1" });
    expect(last.scratch.referenceNote).toBe("Using a reference photo isn't available yet. Describe the look in words for now.");
    expect(last.scratch.reference).toBeNull();
    // never read as "pictures from words are coming soon" or as a failed save
    expect(last.saveFailed).toBe(false);
    expect(last.wholePictureSoon).toBeFalsy();
    await settle();
    expect(create.mock.calls.at(-1)![0].referenceMediaId).toBeUndefined();
  });
  it("choosing another photo clears the note", async () => {
    create.mockRejectedValueOnce(new ApiError("VALIDATION_ERROR", "That reference photo is too big to use. Choose a smaller one.", 422));
    await withReference();
    await settle();
    expect(last.scratch.referenceNote).toMatch(/too big/);
    await act(async () => drive.onSelect?.([{ id: "m2", name: "Small.jpg", url: "" }]));
    expect(last.scratch.referenceNote).toBeNull();
    expect(last.scratch.reference).toMatchObject({ name: "Small.jpg" });
  });
  it("only a refusal about the reference counts (not another failure, not a plan without one)", () => {
    expect(refusedReference(new ApiError("NOT_FOUND", "That reference photo isn't in your Drive any more. Choose another.", 404), true)).toBe(true);
    expect(refusedReference(new ApiError("NOT_FOUND", "That product was not found.", 404), true)).toBe(false);
    expect(refusedReference(new ApiError("INTERNAL", "reference", 500), true)).toBe(false);
    expect(refusedReference(new ApiError("NOT_FOUND", "That reference photo isn't in your Drive any more.", 404), false)).toBe(false);
  });
});

describe("SMALLS: Drive's Make variations starts the plan with that photo as its reference", () => {
  it("the reference is on the plan from the start and goes with the first save; nothing is made", async () => {
    await render({ scratchFields: true, startReference: { mediaId: "m7", name: "Hamper.jpg" } });
    expect(last.scratch.reference).toMatchObject({ mediaId: "m7", name: "Hamper.jpg" });
    await type("The hamper on a banana leaf");
    await settle();
    expect(create.mock.calls[0]![0]).toMatchObject({ referenceMediaId: "m7" });
  });
  it("another start never takes it", async () => {
    await render({ scratchFields: false, startReference: { mediaId: "m7" } });
    expect(last.scratch).toBeUndefined();
    await type("A bowl");
    await settle();
    expect(create.mock.calls[0]?.[0].referenceMediaId).toBeUndefined();
  });
});

describe("A5-18: a plan's Make 2 more versions", () => {
  const PLAN = "a1b2c3d4e5f60718293a4b5c";
  it("the first save carries the plan, a later edit never sends it (the patch body is closed), and the way back is offered", async () => {
    searchStr = `plan=${PLAN}`;
    patch.mockResolvedValue({ brief: {}, warnings: [] });
    await render({ free: false });
    expect(host.querySelector(`a[href="/dashboard/growth/campaigns/new/plan?draft=${PLAN}"]`)?.textContent).toBe("Back to the plan");
    await type("A tea garden at sunrise");
    await settle();
    expect(create.mock.calls[0]![0]).toMatchObject({ planId: PLAN });
    searchStr = `plan=${PLAN}&c=c1`;
    await render({ free: false });
    await type("A tea garden at dusk");
    await settle();
    for (const call of patch.mock.calls) expect(call[0].planId).toBeUndefined();
  });
  it("a plan id that is not an id is neither sent nor linked", async () => {
    searchStr = "plan=not-an-id";
    await render({ free: false });
    expect(host.querySelector("a")).toBeNull();
    await type("A tea garden at sunrise");
    await settle();
    expect(create.mock.calls[0]?.[0].planId).toBeUndefined();
  });
});

describe("A5-18: switching picture and words on a plan's brief", () => {
  const PLAN = "a1b2c3d4e5f60718293a4b5c";
  const brief = (over: Props = {}) => ({ productIds: [], line: "", scene: "A bowl", language: "en", format: "feed", noAiPeople: false, photoMediaIds: [], count: 4, ...over });
  it("★puts the old brief away (the plan's list shows ONE entry after a switch)", async () => {
    searchStr = `plan=${PLAN}&c=c1`;
    savedCreative = { id: "c1", kind: "image", status: "brief", brief: brief({ planId: PLAN }), languages: ["en"], warnings: [] };
    await render({ free: false });
    await act(async () => last.onKind("words"));
    expect(discard).toHaveBeenCalledTimes(1);
    expect(discard).toHaveBeenCalledWith("c1");
  });
  it("leaves a brief that is not this plan's, one that has moved on, and a screen with no plan alone", async () => {
    searchStr = `plan=${PLAN}&c=c1`;
    savedCreative = { id: "c1", kind: "image", status: "brief", brief: brief({ planId: "f".repeat(24) }), languages: ["en"], warnings: [] };
    await render({ free: false });
    await act(async () => last.onKind("words"));
    expect(discard).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    host.remove();
    searchStr = `plan=${PLAN}&c=c1`;
    savedCreative = { id: "c1", kind: "image", status: "previews_failed", brief: brief({ planId: PLAN }), languages: ["en"], warnings: [] };
    await render({ free: false });
    await act(async () => last.onKind("words"));
    expect(discard).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    host.remove();
    searchStr = "c=c1";
    savedCreative = { id: "c1", kind: "image", status: "brief", brief: brief(), languages: ["en"], warnings: [] };
    await render({ free: false });
    await act(async () => last.onKind("words"));
    expect(discard).not.toHaveBeenCalled();
  });
  it("the way back follows the saved brief's planId when the address has no plan", async () => {
    searchStr = "c=c1";
    savedCreative = { id: "c1", kind: "image", status: "brief", brief: brief({ planId: PLAN }), languages: ["en"], warnings: [] };
    await render({ free: false });
    expect(host.querySelector(`a[href="/dashboard/growth/campaigns/new/plan?draft=${PLAN}"]`)?.textContent).toBe("Back to the plan");
  });
});

describe("MAKE3: Also using", () => {
  it("the lines Studio learned and the Brand Kit's rules are handed to the view; unread or none stay out", async () => {
    memoryData = { pages: [{ totalLines: 6, rules: [] }] };
    brandKitData = { effective: { colors: [{}], logos: [], rules: ["a", "b", "c", "d"] } };
    await render();
    expect(last.alsoUsing).toEqual({ taste: 6, rules: 4 });
  });
  it("a failed read is not a zero", async () => {
    await render();
    expect(last.alsoUsing).toEqual({ taste: null, rules: null });
  });
});

describe("MAKE3 round 2: the scratch fields belong to Start from scratch", () => {
  const rerender = async (props: Props) => await act(async () => root.render(<BriefScreen free {...props} />));
  it("a plan that switched to a product start sends neither use nor a reference, and a saved one is told once to let both go", async () => {
    await render({ scratchFields: true });
    await act(async () => last.scratch.onUse("post"));
    await act(async () => drive.onSelect?.([{ id: "m1", name: "Rasam.jpg", url: "" }]));
    await type("A bowl of rasam");
    await settle();
    expect(create.mock.calls[0]![0]).toMatchObject({ use: "post", referenceMediaId: "m1" });
    await rerender({ scratchFields: false, scratchGone: true });
    await settle();
    // the move itself sends the nulls (no product has to be added first), in the same update that cleared the fields
    const sent = patch.mock.calls.at(-1)![0];
    expect(sent.use).toBeNull();
    expect(sent.referenceMediaId).toBeNull();
    expect(last.scratch).toBeUndefined();
    await act(async () => pickerProps.onChange?.(["p1"], [{ id: "p1", title: "Saree" }]));
    await settle();
    expect(patch.mock.calls.at(-1)![0]).toMatchObject({ use: null, referenceMediaId: null });
  });
  it("viewing An idea (or any move that is not the product start) keeps the use and the reference, sends nothing about them, and going back shows them again", async () => {
    await render({ scratchFields: true });
    await act(async () => last.scratch.onUse("post"));
    await act(async () => drive.onSelect?.([{ id: "m1", name: "Rasam.jpg", url: "" }]));
    await type("A bowl of rasam");
    await settle();
    const calls = patch.mock.calls.length;
    await rerender({ scratchFields: false, scratchGone: false });
    await settle();
    for (const c of patch.mock.calls.slice(calls)) {
      expect(c[0]).not.toHaveProperty("use", null);
      expect(c[0]).not.toHaveProperty("referenceMediaId", null);
    }
    await rerender({ scratchFields: true, scratchGone: false });
    expect(last.scratch.use).toBe("post");
    expect(last.scratch.reference).toMatchObject({ mediaId: "m1" });
  });
  it("before a plan is saved, the switch leaves them out of the new plan altogether", async () => {
    await render({ scratchFields: true });
    await act(async () => last.scratch.onUse("ad"));
    await act(async () => drive.onSelect?.([{ id: "m1", name: "Rasam.jpg", url: "" }]));
    await rerender({ scratchFields: false, scratchGone: true });
    await type("A bowl of rasam");
    await settle();
    const body = create.mock.calls[0]![0];
    expect(body.use).toBeUndefined();
    expect(body.referenceMediaId).toBeUndefined();
  });
  it("a plan that never had the scratch fields sends nothing of them (and no null)", async () => {
    await render();
    await type("A table");
    await settle();
    expect(create.mock.calls[0]![0].use).toBeUndefined();
    expect(create.mock.calls[0]![0].referenceMediaId).toBeUndefined();
  });
  it("Save plan handles a refused reference as the autosave does: the words are shown and the reference is left off, not a failed save", async () => {
    create.mockReset().mockRejectedValue(new ApiError("VALIDATION_ERROR", "That reference photo is too big to use. Choose a smaller one.", 422));
    await render({ scratchFields: true });
    await act(async () => drive.onSelect?.([{ id: "m1", name: "Rasam.jpg", url: "" }]));
    await act(async () => last.scratch && void 0);
    await act(async () => void (await last.onSave()));
    expect(last.scratch.referenceNote).toMatch(/too big/);
    expect(last.scratch.reference).toBeNull();
    expect(last.saveFailed).toBe(false);
  });
});

describe("MAKE3 round 3: a plan opened on its own page shows its reference", () => {
  const saved = (reference: Props, over: Props = {}) => ({ id: "c1", kind: "image", status: "brief", brief: { productIds: [], line: "", scene: "A bowl", language: "en", format: "feed", noAiPeople: false, photoMediaIds: [], count: 4, referenceMediaId: "m1", ...over }, languages: ["en"], warnings: [], reference });
  const open = async () => {
    searchStr = "c=c1";
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root.render(<BriefScreen />));
    await settle();
  };
  it("with no scratch prop, a saved reference is still handed to the view (name and picture) so it can be shown and removed", async () => {
    savedCreative = saved({ mediaId: "m1", name: "Rasam bowl.jpg", thumbUrl: "https://x/t.jpg", gone: false });
    await open();
    expect(last.scratch.reference).toEqual({ mediaId: "m1", name: "Rasam bowl.jpg", url: "https://x/t.jpg" });
    await act(async () => last.scratch.onClearReference());
    expect(last.scratch.reference).toBeNull();
  });
  it("adding a product sends referenceMediaId null", async () => {
    savedCreative = saved({ mediaId: "m1", name: "Rasam bowl.jpg", thumbUrl: null, gone: false });
    await open();
    await act(async () => pickerProps.onChange?.(["p1"], [{ id: "p1", title: "Saree" }]));
    await settle();
    expect(patch.mock.calls.at(-1)![0]).toMatchObject({ referenceMediaId: null });
    expect(last.scratch.reference).toBeNull();
  });
  it("a gone reference is cleared at the api once, and not again on later edits' behalf of the same id", async () => {
    savedCreative = saved({ mediaId: "m1", name: null, thumbUrl: null, gone: true });
    await open();
    const clears = patch.mock.calls.filter((c) => c[0] && c[0].referenceMediaId === null && Object.keys(c[0]).length === 1);
    expect(clears).toHaveLength(1);
    await act(async () => void (await vi.advanceTimersByTimeAsync(5000)));
    expect(patch.mock.calls.filter((c) => c[0] && c[0].referenceMediaId === null && Object.keys(c[0]).length === 1)).toHaveLength(1);
  });
  it("the autosave's refused-reference answer is read only while the scratch fields are on, and an identical refused patch is not sent again", async () => {
    create.mockReset().mockRejectedValueOnce(new ApiError("VALIDATION_ERROR", "That reference photo is too big to use. Choose a smaller one.", 422)).mockResolvedValue(created);
    await render({ scratchFields: true });
    await act(async () => drive.onSelect?.([{ id: "m1", name: "Rasam.jpg", url: "" }]));
    await type("A bowl");
    await settle();
    expect(last.scratch.referenceNote).toMatch(/too big/);
    expect(last.scratch.reference).toBeNull();
    await settle();
    await settle();
    // exactly one refused save, then one without the reference; the same refused body is never sent again
    expect(create.mock.calls).toHaveLength(2);
    expect(create.mock.calls[0]![0]).toMatchObject({ referenceMediaId: "m1" });
    expect(create.mock.calls[1]![0]).not.toHaveProperty("referenceMediaId");
  });
});

describe("MAKE3 round 2: a saved plan shows its reference", () => {
  const saved = (reference: Props | undefined) => ({ id: "c1", kind: "image", status: "brief", brief: { productIds: [], line: "", scene: "A bowl", language: "en", format: "feed", noAiPeople: false, photoMediaIds: [], count: 4, use: "post", referenceMediaId: "m1" }, languages: ["en"], warnings: [], ...(reference ? { reference } : {}) });
  it("opens with the reference's name and picture, not an id", async () => {
    searchStr = "c=c1";
    savedCreative = saved({ mediaId: "m1", name: "Rasam bowl.jpg", thumbUrl: "https://x/t.jpg", gone: false });
    await render({ scratchFields: true, free: false });
    expect(last.scratch.reference).toEqual({ mediaId: "m1", name: "Rasam bowl.jpg", url: "https://x/t.jpg" });
    expect(last.scratch.use).toBe("post");
    expect(last.scratch.referenceNote).toBeNull();
  });
  it("a reference whose file has left the Drive is not shown as chosen: the plan says so in plain words", async () => {
    searchStr = "c=c1";
    savedCreative = saved({ mediaId: "m1", name: null, thumbUrl: null, gone: true });
    await render({ scratchFields: true, free: false });
    expect(last.scratch.reference).toBeNull();
    expect(last.scratch.referenceNote).toMatch(/isn't in your Drive any more/);
  });
  it("an api that predates the field still shows the reference as chosen (without a name)", async () => {
    searchStr = "c=c1";
    savedCreative = saved(undefined);
    await render({ scratchFields: true, free: false });
    expect(last.scratch.reference).toEqual({ mediaId: "m1" });
  });
});

describe("a suggestion opened from the simple page", () => {
  const startPlan = { plan: { ideaId: "i9", ideaKind: "festival", title: "T", why: "", products: [], scene: "A table", language: "en", format: "feed", timeZone: "UTC" } };
  it("★saves no idea until previews are bought", async () => {
    quoteValue = { main: { token: "t", peaks: 240, expiresAt: Date.now() + 15 * 60_000 }, cutout: null, totalPeaks: 240 };
    await render({ startPlan });
    await settle();
    expect(create.mock.calls[0]![0]).not.toHaveProperty("ideaId");
    expect(patch).not.toHaveBeenCalled();
    await act(async () => void last.onMake());
    expect(pressCalls).toHaveLength(1);
    expect(patch).toHaveBeenCalledWith({ ideaId: "i9", ideaKind: "festival" });
  });
  it("★carries the photo chosen there", async () => {
    quoteValue = { main: { token: "t", peaks: 240, expiresAt: Date.now() + 15 * 60_000 }, cutout: null, totalPeaks: 240 };
    await render({ startPlan: { plan: { ...startPlan.plan, products: [{ id: "p1", title: "P", mediaId: "m-chosen", photoUrl: "https://x/c.jpg" }] } } });
    await settle();
    expect(create.mock.calls[0]![0]).toMatchObject({ productIds: ["p1"], photoMediaIds: ["m-chosen"] });
  });
  const withProduct = { plan: { ...startPlan.plan, products: [{ id: "p1", title: "Saree", mediaId: "m1" }] } };
  const priced = () => (quoteValue = { main: { token: "t", peaks: 240, expiresAt: Date.now() + 15 * 60_000 }, cutout: null, totalPeaks: 240 });
  const linked = () => patch.mock.calls.filter((c) => "ideaId" in (c[0] as object));

  it("★links the idea while the plan is still that suggestion", async () => {
    priced();
    await render({ startPlan: withProduct });
    await settle();
    await act(async () => void last.onMake());
    expect(linked()).toHaveLength(1);
  });

  it("★another product, or words instead of a picture, links no idea", async () => {
    for (const change of [() => pickerProps.onChange(["p9"], [{ id: "p9", title: "Lamp", photo: { mediaId: "m9", url: "https://x/9.jpg" } }]), () => last.onKind("words")]) {
      priced();
      pressCalls.length = 0;
      await render({ startPlan: withProduct });
      await settle();
      await act(async () => void change());
      await settle();
      await settle();
      await act(async () => void last.onMake());
      expect(pressCalls).toHaveLength(1);
      expect(linked()).toHaveLength(0);
      await act(async () => root.unmount());
      host.remove();
      await render({});
    }
  });
});
