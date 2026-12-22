// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useEffect } from "react";
import { useSeededZone } from "./use-seeded-zone";

let host: HTMLDivElement;
let root: Root;
const box: { v: ReturnType<typeof useSeededZone> | null } = { v: null };
function Probe({ initial, business, bizKey }: { initial?: string; business: string | null; bizKey?: string }) {
  const out = useSeededZone(initial, business, bizKey ?? "b1");
  useEffect(() => {
    box.v = out;
  });
  return null;
}
const render = (p: { initial?: string; business: string | null; bizKey?: string }) => act(async () => root.render(<Probe {...p} />));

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

describe("useSeededZone (TZONE review)", () => {
  it("is not known until the business's zone is read, then takes it once", async () => {
    await render({ business: null });
    expect(box.v).toMatchObject({ known: false });
    await render({ business: "Asia/Dubai" });
    expect(box.v).toMatchObject({ zone: "Asia/Dubai", known: true });
  });
  it("a zone the person picked is not overwritten when the business's zone arrives or changes", async () => {
    await render({ business: null });
    await act(async () => box.v!.pick("Europe/London"));
    await render({ business: "Asia/Dubai" });
    expect(box.v).toMatchObject({ zone: "Europe/London", known: true });
    await render({ business: "America/New_York" });
    expect(box.v!.zone).toBe("Europe/London");
  });
  it("a zone seeded from the business is not overwritten by a later change of it", async () => {
    await render({ business: "Asia/Dubai" });
    await render({ business: "Asia/Tokyo" });
    expect(box.v!.zone).toBe("Asia/Dubai");
  });
  it("★a switch to another business reseeds from ITS zone and drops the pick made for the other one", async () => {
    await render({ business: "Asia/Dubai", bizKey: "b1" });
    await act(async () => box.v!.pick("Europe/London"));
    expect(box.v!.zone).toBe("Europe/London");
    await render({ business: null, bizKey: "b2" }); // the other business's zone is not read yet
    expect(box.v).toMatchObject({ known: false });
    await render({ business: "Asia/Tokyo", bizKey: "b2" });
    expect(box.v).toMatchObject({ zone: "Asia/Tokyo", known: true });
  });
  it("the caller's own zone is known at once and wins", async () => {
    await render({ initial: "Europe/Paris", business: null });
    expect(box.v).toMatchObject({ zone: "Europe/Paris", known: true });
    await render({ initial: "Europe/Paris", business: "Asia/Dubai" });
    expect(box.v!.zone).toBe("Europe/Paris");
  });
});
