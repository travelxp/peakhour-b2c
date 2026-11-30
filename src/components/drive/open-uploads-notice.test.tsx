// @vitest-environment jsdom
/**
 * How many uploads are running, and what a person sees at the limit: told BEFORE they pick a file, with a way out (cancel a running upload,
 * clear the ones that never finished), instead of letting the upload start and the api turn it away.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { MediaRule } from "@/lib/media-rules";
import type { OpenUploads } from "@/lib/api/media-uploads";

const state = vi.hoisted(() => ({ open: undefined as unknown, calls: [] as string[] }));
vi.mock("@/lib/api", async (orig) => {
  const m = await orig<typeof import("@/lib/api")>();
  return {
    ...m,
    api: {
      ...m.api,
      get: vi.fn(async (path: string) => (path === "/v1/media/uploads" ? state.open : Promise.reject(new Error(`unexpected GET ${path}`)))),
      post: vi.fn(async (path: string) => {
        state.calls.push(`POST ${path}`);
        return { cleared: 2, failed: 0 };
      }),
      delete: vi.fn(async (path: string) => {
        state.calls.push(`DELETE ${path}`);
        return { aborted: true };
      }),
    },
  };
});

const { OpenUploadsNotice, atLimit, limitSentence } = await import("./open-uploads-notice");
const { UploadTab } = await import("./drive-picker-upload");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
beforeEach(() => {
  vi.clearAllMocks();
  state.calls = [];
  state.open = undefined;
});

const flush = async () => {
  for (let i = 0; i < 5; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 5))));
};
function render(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>));
}

const up = (id: string, state: "running" | "stuck" = "running") => ({ id, name: `${id}.mp4`, sizeBytes: 10, startedAt: "2026-11-30T05:00:00Z", state });
const many = (n: number, extra: OpenUploads["uploads"] = []): OpenUploads => ({
  limit: 20,
  running: n,
  stuck: extra.length,
  uploads: [...Array.from({ length: n }, (_, i) => up(`r${i}`)), ...extra],
});

describe("the open-uploads notice", () => {
  it("says nothing when nothing is open", () => {
    render(<OpenUploadsNotice data={many(0)} onChanged={vi.fn()} />);
    expect(host.textContent).toBe("");
  });

  it("shows how many are running", () => {
    render(<OpenUploadsNotice data={many(3)} onChanged={vi.fn()} />);
    expect(host.textContent).toContain("3 of 20 uploads running");
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it("at the limit, says so in plain words and lists the running uploads to cancel", async () => {
    const onChanged = vi.fn();
    render(<OpenUploadsNotice data={many(20)} onChanged={onChanged} />);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(limitSentence(many(20)));
    const cancel = host.querySelector<HTMLButtonElement>('button[aria-label="Cancel r0.mp4"]')!;
    await act(async () => cancel.click());
    await flush();
    expect(state.calls).toEqual(["DELETE /v1/media/uploads/r0"]);
    expect(onChanged).toHaveBeenCalled();
  });

  it("names the ones that never finished, says they are not counted, and clears them", async () => {
    const onChanged = vi.fn();
    render(<OpenUploadsNotice data={many(2, [up("s1", "stuck"), up("s2", "stuck")])} onChanged={onChanged} />);
    expect(host.textContent).toContain("2 earlier uploads never finished");
    const clear = [...host.querySelectorAll("button")].find((b) => b.textContent === "Clear them")!;
    await act(async () => clear.click());
    await flush();
    expect(state.calls).toEqual(["POST /v1/media/uploads/clear-stuck"]);
    expect(onChanged).toHaveBeenCalled();
  });

  it("a stuck upload is never offered as a running one to cancel", () => {
    render(<OpenUploadsNotice data={many(20, [up("s1", "stuck")])} onChanged={vi.fn()} />);
    expect(host.querySelector('button[aria-label="Cancel s1.mp4"]')).toBeNull();
  });

  it("atLimit reads the api's own limit", () => {
    expect(atLimit(undefined)).toBe(false);
    expect(atLimit(many(19))).toBe(false);
    expect(atLimit(many(20))).toBe(true);
  });
});

describe("the Upload tab at the limit", () => {
  const rule: MediaRule = { key: "post:tiktok", label: "a TikTok post", maxCount: 1, video: { formats: ["video/mp4"] } } as MediaRule;
  const tab = () => (
    <UploadTab rule={rule} room={1} requirePublicUrl={false} visibility={undefined} onDone={vi.fn()} />
  );

  it("offers no way to choose a file, and says why", async () => {
    state.open = many(20);
    render(tab());
    await flush();
    expect(host.textContent).toContain("Uploading is paused until some uploads finish.");
    expect(host.textContent).not.toContain("Choose a file");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("most at once");
  });

  it("still offers it, with the count, below the limit", async () => {
    state.open = many(2);
    render(tab());
    await flush();
    expect(host.textContent).toContain("2 of 20 uploads running");
    expect(host.textContent).toContain("Choose a file");
  });

  it("carries on as before when the api cannot say", async () => {
    state.open = undefined;
    render(tab());
    await flush();
    expect(host.textContent).toContain("Choose a file");
  });
});
