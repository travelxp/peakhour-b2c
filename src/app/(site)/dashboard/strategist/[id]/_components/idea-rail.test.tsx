// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

vi.mock("@/components/console/channel-logo", () => ({ ChannelLogo: () => null }));

const { ElsewhereCard } = await import("./idea-rail");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Use it elsewhere (the one place a content idea is tied to its draft)", () => {
  it("Make a post from it opens Create with the idea's 24-hex id, built by writeItHref", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const id = "65f0c0ffee0000000000a001";
    await act(async () => root.render(<ElsewhereCard idea={{ _id: id, title: "Ten tips", channels: ["linkedin"] } as never} />));
    const href = host.querySelector("a")?.getAttribute("href") ?? "";
    expect(href).toBe(`/dashboard/content/create?text=Ten%20tips&label=Ten%20tips&idea=${id}`);
    act(() => root.unmount());
  });
});
