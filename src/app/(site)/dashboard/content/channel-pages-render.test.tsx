// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * The real LinkedIn and X pages with the REAL ComposeSheetProvider: both put a New post button in the header, and both crashed on every
 * visit while the provider sat below the header. Only the data hooks and the heavy tools are stubbed.
 */
vi.mock("next/dynamic", () => ({
  default: () =>
    function SheetStub(props: { open: boolean; channel?: string | null }) {
      return <div data-sheet data-open={String(props.open)} data-channel={props.channel ?? ""} />;
    },
}));
let query = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
  usePathname: () => "/dashboard/content/linkedin",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/hooks/use-home-summary", () => ({ useHomeSummary: () => ({ data: undefined, isLoading: true, isError: false }) }));
vi.mock("@/hooks/use-content-numbers", () => ({ useContentNumbers: () => [] }));
vi.mock("@/hooks/use-content-results", () => ({
  useContentResults: () => ({ data: undefined, isError: false }),
  useFollowerSeries: () => ({ data: undefined, isError: false }),
}));
vi.mock("./linkedin/_components/linkedin-tools", () => ({ LinkedInTools: ({ section }: { section: string }) => <p>tools {section}</p> }));
vi.mock("./linkedin/_components/page-switcher", () => ({ PageSwitcher: () => null }));
vi.mock("./linkedin/_components/composer-identity", () => ({ useLinkedInIdentity: () => ({ data: undefined }) }));

const { default: LinkedInPage } = await import("./linkedin/page");
const { default: XPage } = await import("./x/page");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  query = "";
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe.each([
  { name: "LinkedIn", Page: LinkedInPage, channel: "linkedin" },
  { name: "X", Page: XPage, channel: "x" },
])("$name channel page", ({ Page, channel }) => {
  it.each(["", "tab=posts"])("opens (%s), and the header's New post opens one sheet on its own channel", async (q) => {
    query = q;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Page />
        </QueryClientProvider>,
      ),
    );
    expect(host.querySelector("h1")).not.toBeNull();
    const button = [...host.querySelectorAll("button")].find((b) => /new post/i.test(b.textContent ?? ""))!;
    await act(async () => button.click());
    const sheets = host.querySelectorAll("[data-sheet][data-open=true]");
    expect(sheets.length).toBe(1);
    expect(sheets[0].getAttribute("data-channel")).toBe(channel);
  });
});
