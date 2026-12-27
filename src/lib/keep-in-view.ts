/**
 * Scroll an element to the top and keep it there while the page settles. A link to an anchor lands before the cards above it have drawn (their queries
 * resolve later), so one jump is moved off the target by the layout that follows. This re-scrolls on every size change of `observe` for a short window and
 * stops the moment the person scrolls, touches, clicks or presses a key. Returns the stop function.
 */
export interface KeepInViewDeps {
  /** The element whose size changes move the target (the page body). */
  observe: object;
  win: Pick<Window, "addEventListener" | "removeEventListener">;
  makeObserver?: ((cb: () => void) => { observe(el: unknown): void; disconnect(): void }) | undefined;
  ms?: number;
}

const USER_EVENTS = ["wheel", "touchstart", "keydown", "mousedown"] as const;

export function keepInView(el: { scrollIntoView: (o?: ScrollIntoViewOptions) => void }, deps: KeepInViewDeps): () => void {
  let done = false;
  const scroll = () => {
    if (!done) el.scrollIntoView({ block: "start" });
  };
  scroll();
  const ro = deps.makeObserver?.(scroll) ?? null;
  ro?.observe(deps.observe);
  const stop = () => {
    if (done) return;
    done = true;
    ro?.disconnect();
    clearTimeout(timer);
    for (const e of USER_EVENTS) deps.win.removeEventListener(e, stop);
  };
  const timer = setTimeout(stop, deps.ms ?? 3000);
  for (const e of USER_EVENTS) deps.win.addEventListener(e, stop, { passive: true });
  return stop;
}

/** The real browser's wiring of `keepInView`. */
export function keepInViewInBrowser(el: HTMLElement): () => void {
  return keepInView(el, {
    observe: document.body,
    win: window,
    makeObserver: typeof ResizeObserver === "undefined" ? undefined : (cb) => new ResizeObserver(cb) as unknown as { observe(el: unknown): void; disconnect(): void },
  });
}
