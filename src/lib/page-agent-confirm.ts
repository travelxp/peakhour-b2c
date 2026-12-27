/**
 * The queue of questions the page agent asks the person ("Sends ...", "Starts ..."). One at a time, oldest first, each answered true or false.
 * An answer never comes from code: only `answer`, called by the dialog's buttons, resolves one; an aborted wait (the turn stopped, or the bridge's own timeout) is a no.
 */

export interface PendingConfirm {
  id: number;
  sentence: string;
}

interface Entry extends PendingConfirm {
  resolve: (ok: boolean) => void;
}

let next = 1;
let queue: Entry[] = [];
const listeners = new Set<() => void>();
let shown: readonly PendingConfirm[] = [];

function publish() {
  shown = queue.map(({ id, sentence }) => ({ id, sentence }));
  for (const l of listeners) l();
}

/** Asks the person. Resolves true only when they press Allow. */
export function askThePerson(sentence: string, signal?: AbortSignal): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const entry: Entry = { id: next++, sentence, resolve };
    if (signal?.aborted) return resolve(false);
    signal?.addEventListener("abort", () => answer(entry.id, false), { once: true });
    queue = [...queue, entry];
    publish();
  });
}

/** The person's answer to the question `id`. A second answer, or one for a question that is gone, does nothing. */
export function answer(id: number, ok: boolean): void {
  const entry = queue.find((e) => e.id === id);
  if (!entry) return;
  queue = queue.filter((e) => e !== entry);
  publish();
  entry.resolve(ok);
}

export const subscribeConfirms = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const pendingConfirms = (): readonly PendingConfirm[] => shown;

/** Test only. */
export function resetConfirms(): void {
  for (const e of queue) e.resolve(false);
  queue = [];
  publish();
}
