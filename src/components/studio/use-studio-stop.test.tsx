// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { studioJobs } from "@/lib/studio-strip";

const h = vi.hoisted(() => ({ mutate: vi.fn(), toast: vi.fn() }));
vi.mock("@/hooks/use-jobs", () => ({ useCancelJob: () => ({ mutate: h.mutate, isPending: false, variables: undefined }) }));
vi.mock("sonner", () => ({ toast: Object.assign(h.toast, { error: vi.fn() }) }));

import { useStudioStop } from "./use-studio-stop";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function List({ rows }: { rows: Parameters<typeof studioJobs>[0] }) {
  const jobs = studioJobs(rows);
  const { press, box } = useStudioStop(jobs);
  return (
    <>
      {jobs.map((j) => (
        <button key={j.id} id={j.id} onClick={() => press(j)}>
          Stop
        </button>
      ))}
      {box}
    </>
  );
}

let host: HTMLDivElement;
let root: Root;
const draw = (rows: Parameters<typeof studioJobs>[0]) => act(async () => root.render(<List rows={rows} />));
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click());
const batch = { _id: "b", kind: "creative_batch", displayName: "Making previews for your products", status: "pending" as const, peaks: 330, stopCharges: 330 };

beforeEach(() => {
  h.mutate.mockReset();
  h.toast.mockReset();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("Stop on a Studio job", () => {
  it("a batch says its full price before anything is stopped, then what the api charged", async () => {
    await draw([batch]);
    await click(document.getElementById("b"));
    expect(h.mutate).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("the 330 Peaks for this job are charged");
    await click([...document.querySelectorAll("button")].find((b) => b.textContent === "Stop it"));
    expect(h.mutate.mock.calls.map((c) => c[0])).toEqual(["b"]);
    h.mutate.mock.calls[0]![1].onSuccess({ stopCharges: 330 });
    expect(h.toast).toHaveBeenCalledWith("Stopped. What is already made is kept, and the 330 Peaks for this job are charged.");
  });

  it("the box closes when the batch ends by itself", async () => {
    await draw([batch]);
    await click(document.getElementById("b"));
    await draw([]);
    expect(document.body.textContent).not.toContain("Stop it");
  });

  it("a single press is stopped at once, and is said to finish even when the list still had it queued", async () => {
    await draw([{ _id: "f", kind: "creative_final", status: "pending", peaks: 220, stopCharges: 0 }]);
    await click(document.getElementById("f"));
    expect(h.mutate).toHaveBeenCalledTimes(1);
    h.mutate.mock.calls[0]![1].onSuccess({ stopCharges: 220 });
    expect(h.toast).toHaveBeenCalledWith("This one can't be stopped part-way, so it finishes. The 220 Peaks for this job are charged.");
  });
});
