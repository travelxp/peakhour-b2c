// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import React, { act, Fragment } from "react";
import { createRoot } from "react-dom/client";
import { fmtNum, setNumberLocale } from "@/lib/number-format";
import { useNumberLocale } from "./use-number-locale";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => setNumberLocale(undefined));

/** A page that formats a number but never reads auth, under the same keyed boundary the dashboard shell uses. */
function Figure() {
  return <span data-testid="n">{fmtNum(1234567)}</span>;
}
function Shell({ children }: { children: React.ReactNode }) {
  const key = useNumberLocale();
  // `children` is the SAME element across Shell's re-renders (as the layout's page area is), so only a changed key makes it re-render
  return <Fragment key={key}>{children}</Fragment>;
}

describe("a number-rendering component that does not read useAuth", () => {
  it("★shows the new grouping when the locale changes after it mounted (it kept the stale string before)", async () => {
    setNumberLocale("en-US");
    await Promise.resolve();
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<Shell><Figure /></Shell>));
    expect(host.textContent).toBe("1,234,567");
    await act(async () => {
      setNumberLocale("en-IN"); // the person flipped the switch / /me arrived late
      await Promise.resolve();
    });
    expect(host.textContent).toBe("12,34,567");
    await act(async () => root.unmount());
    host.remove();
  });
});
