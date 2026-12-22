import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** jsdom lacks what ui-sdk popups, scroll areas and the agent bridge touch (testing.md in the ui-sdk skill). */
export { act };
export function installDomStubs() {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as { __UI_SDK_STRICT__?: boolean }).__UI_SDK_STRICT__ = true;
  HTMLElement.prototype.showPopover = function () {};
  HTMLElement.prototype.hidePopover = function () {};
  Element.prototype.getAnimations = () => [];
  Element.prototype.scrollIntoView = function () {};
  (Element.prototype as { checkVisibility?: () => boolean }).checkVisibility = () => true;
  Element.prototype.getClientRects = () => [] as unknown as DOMRectList;
  document.elementFromPoint = () => null;
  document.elementsFromPoint = () => [];
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  document.head.append(Object.assign(document.createElement("style"), { textContent: "[popover] { display: block !important }" }));
}

export interface Mounted {
  container: HTMLDivElement;
  root: Root;
  unmount: () => void;
  rerender: (node: ReactNode) => Promise<void>;
}

export async function mount(node: ReactNode): Promise<Mounted> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const draw = (n: ReactNode) => root.render(<QueryClientProvider client={qc}>{n}</QueryClientProvider>);
  await act(async () => draw(node));
  await settle();
  return {
    container,
    root,
    rerender: async (n) => {
      await act(async () => draw(n));
      await settle();
    },
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

export async function settle(ms = 20) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

/** The button or link whose name (aria-label, else text) contains `name`. */
export function byName(name: string, root: ParentNode = document): HTMLElement | null {
  const all = [...root.querySelectorAll<HTMLElement>("button, a, [role=menuitem], textarea, input")];
  return all.find((el) => (el.getAttribute("aria-label") ?? (el as HTMLInputElement).labels?.[0]?.textContent ?? el.textContent ?? "").includes(name)) ?? null;
}

export async function click(el: Element | null) {
  if (!el) throw new Error("nothing to click");
  await act(async () => {
    (el as HTMLElement).click();
  });
  await settle();
}
