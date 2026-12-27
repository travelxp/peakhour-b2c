// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { ScheduleTimePicker } from "./schedule-time-picker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** ★THE PICKER NEVER OFFERS THE BROWSER'S ZONE (owner 2026-12-23): no "Use your local timezone" button and no browser zone as the placeholder; the zone is the one it was given. */
describe("ScheduleTimePicker", () => {
  it("offers no browser zone: the zone box shows the zone given, and there is no local-zone shortcut", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(<ScheduleTimePicker value={new Date("2026-12-24T14:00:00Z")} timezone="America/New_York" onChange={() => {}} />));
    const toggle = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("America/New_York"))!;
    act(() => toggle.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(host.textContent).not.toMatch(/Use your local timezone/i);
    expect(host.querySelector<HTMLInputElement>("#schedule-tz")!.placeholder).toBe("America/New_York");
    act(() => root.unmount());
    host.remove();
  });
});
