/**
 * The light half of prefetch-on-intent (hover, focus, touch): the debounce and the Data Saver check.
 * The heavy half (the per-destination query table, lib/nav-prefetch.ts) is imported only when a debounce fires, so the dashboard shell does not carry it.
 */

export const INTENT_DELAY_MS = 100;

export interface PrefetchContext {
  orgId: string | undefined;
  businessId: string | undefined;
  isAuthenticated: boolean;
}

interface ConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
}

/** True on Data Saver or a 2g link, where a speculative request costs the user. */
export function shouldSkipPrefetch(
  connection: ConnectionLike | undefined = (typeof navigator !== "undefined"
    ? (navigator as Navigator & { connection?: ConnectionLike }).connection
    : undefined),
): boolean {
  if (!connection) return false;
  return connection.saveData === true || connection.effectiveType === "2g" || connection.effectiveType === "slow-2g";
}

/**
 * Debounce per href. `schedule` starts (or restarts) the timer; `cancel` clears
 * it when intent ends (pointer left, focus moved on). `skip` is read when the
 * timer fires, so a connection that degrades mid-hover is honoured.
 */
export function createIntentScheduler(
  run: (href: string) => void,
  skip: () => boolean = () => shouldSkipPrefetch(),
  delayMs = INTENT_DELAY_MS,
) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  return {
    schedule(href: string) {
      const prior = timers.get(href);
      if (prior) clearTimeout(prior);
      timers.set(
        href,
        setTimeout(() => {
          timers.delete(href);
          if (!skip()) run(href);
        }, delayMs),
      );
    },
    cancel(href: string) {
      const t = timers.get(href);
      if (t) clearTimeout(t);
      timers.delete(href);
    },
  };
}
