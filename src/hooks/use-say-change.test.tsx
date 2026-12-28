// @vitest-environment jsdom
/** A typed change is charged when it is read, so its answer must outlive the panel it was asked in. */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { studioApi, type CreativeView, type TypedChangeResult } from "@/lib/api/creative-studio";
import { FLOW_KEYS, TYPED_LATE_READS_MS } from "@/hooks/use-studio-flow";
import { useSayChange, type SayChangeApi } from "./use-say-change";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let qc: QueryClient;
let api: SayChangeApi;
const Page = ({ onApi }: { onApi: (a: SayChangeApi) => void }) => {
  onApi(useSayChange("c1"));
  return null;
};
const p1 = { id: "p1", layoutVersion: 3 };
const KEY = [FLOW_KEYS.creative, "c1"];
const version = () => qc.getQueryData<CreativeView>(KEY)!.previews[0]!.layoutVersion;
let answer: (r: TypedChangeResult) => void;
let refuse: (e: unknown) => void;

beforeEach(() => {
  qc = new QueryClient();
  vi.spyOn(studioApi, "typedChange").mockImplementation(() => new Promise((ok, no) => ((answer = ok), (refuse = no))));
  root = createRoot(document.createElement("div"));
  act(() => root.render(<QueryClientProvider client={qc}><Page onApi={(a) => (api = a)} /></QueryClientProvider>));
});
afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
});
const ask = (text: string) => act(async () => void api.say(p1, text, {} as never));

it("★keeps each preview's own request: pending, then the answer and the place asked for", async () => {
  act(() => api.patch("p1", { text: "beach please" }));
  await ask("beach please");
  expect([api.of("p1").pending, api.of("p2").pending, api.anyPending]).toEqual([true, false, true]);
  await act(async () => answer({ changed: [], left: ["Your logo is locked."], background: true, backgroundScene: "beach", charged: 5, look: null }));
  expect(api.of("p1")).toMatchObject({ text: "", pending: false, bgOpen: true, bgScene: "beach", answer: { left: ["Your logo is locked."], layoutVersion: 3 } });
  expect(api.of("p2").answer).toBeUndefined();
});

it("a refusal keeps the words", async () => {
  act(() => api.patch("p1", { text: "make it red" }));
  await ask("make it red");
  await act(async () => refuse(new TypeError("Failed to fetch")));
  expect(api.of("p1")).toMatchObject({ text: "make it red", pending: false, refusal: { code: "NETWORK" } });
});

it("★a read that began while the request was being read cannot put the old look back", async () => {
  const view = (v: number) => ({ id: "c1", approval: {}, previews: [{ id: "p1", layoutVersion: v }] }) as unknown as CreativeView;
  qc.setQueryData(KEY, view(3));
  await ask("make it red");
  let late: (v: CreativeView) => void = () => {};
  const read = qc.fetchQuery({ queryKey: KEY, queryFn: () => new Promise<CreativeView>((ok) => (late = ok)) }).catch(() => undefined);
  await act(async () => answer({ changed: ["Offer is now Red"], left: [], background: false, charged: 5, look: { layoutVersion: 4, approval: {}, preview: { id: "p1", layoutVersion: 4 } } as never }));
  await act(async () => {
    late(view(3));
    await read;
  });
  expect(version()).toBe(4);
});

it("★looks again until the api's limit after a dropped connection, and once after an answer", async () => {
  vi.useFakeTimers();
  try {
    const reads = vi.spyOn(qc, "invalidateQueries");
    const creative = () => reads.mock.calls.filter(([f]) => f?.queryKey?.[0] === FLOW_KEYS.creative).length;
    await ask("make it red");
    await act(async () => refuse(new TypeError("Failed to fetch")));
    expect(creative()).toBe(1);
    await act(async () => void vi.advanceTimersByTime(80_000));
    expect(creative()).toBe(1 + TYPED_LATE_READS_MS.length);
    await ask("make it red");
    await act(async () => answer({ changed: ["Offer is now Red"], left: [], background: false, charged: 5, look: { layoutVersion: 4, approval: {}, preview: { id: "p1", layoutVersion: 4 } } as never }));
    expect(creative()).toBe(2 + TYPED_LATE_READS_MS.length);
  } finally {
    vi.useRealTimers();
  }
});
