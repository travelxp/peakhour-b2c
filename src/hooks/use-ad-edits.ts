"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { ApiError, whileKeepalive } from "@/lib/api";
import { studioApi, type AdPart, type CreativeView, type TweakOp, type TweakResult } from "@/lib/api/creative-studio";
import { FLOW_KEYS, showLook } from "@/hooks/use-studio-flow";

/**
 * The free edits of one designed ad. ★One save at a time, each made against the version the one before it left, so two edits never race each other; typing is held back a
 * moment; what is still unsaved is sent when the screen or the page is left, then all of it in ONE request. It lives beside the screen, not in it, so leaving the screen loses nothing.
 */

export type WordPart = "headline" | "offer" | "cta";

export const TYPE_WAIT_MS = 700;
export const NUDGE_WAIT_MS = 400;

export type EditNotice =
  /** `option`: another headline was chosen (no typed words). */
  | { kind: "offer"; part: WordPart; text: string; option?: number }
  | { kind: "tooLong"; part: WordPart }
  | { kind: "conflict" }
  | { kind: "failed"; message?: string };

/** Where a part has been put here, until the api's picture shows it. `version`: the look that holds it (absent while it is being saved). */
export interface Moved {
  x?: number;
  y?: number;
  scale?: number;
  version?: number;
}

export interface EditState {
  typed: Partial<Record<WordPart, string>>;
  moves: Partial<Record<AdPart, Moved>>;
  notice: EditNotice | null;
  saving: boolean;
}

const TOO_LONG = "AD_WORDS_TOO_LONG";
const WORD_PARTS: readonly WordPart[] = ["headline", "offer", "cta"];

const refusalText = (e: unknown) => (e instanceof ApiError && e.status > 0 && e.status < 500 ? { message: e.message } : {});

/** What one edit replaces when both are still unsent. */
const slot = (op: TweakOp): string =>
  op.op === "words.set" ? `words-${op.part}` : op.op === "headline.option" ? "words-headline" : op.op === "words.colour" ? `colour-${op.part}` : op.op === "part.move" ? `move-${op.part}` : op.op;

/** Words can be refused where a move or a colour cannot, so they go on their own. */
const isWords = (op: TweakOp) => op.op === "words.set" || op.op === "headline.option";
/** Undo and Start over cannot go with other edits. */
const isAlone = (op: TweakOp) => op.op === "undo" || op.op === "reset";

/** Unsent edits as the fewest requests: undos taken off the list in order, then the last of each kind together, moves and colours ahead of words. */
function together(ops: TweakOp[]): TweakOp[][] {
  const kept: TweakOp[] = [];
  for (const op of ops) {
    const last = kept[kept.length - 1];
    if (op.op === "reset") kept.splice(0, kept.length, op);
    // An edit that never left is simply not sent.
    else if (op.op === "undo" && last && !isAlone(last)) kept.pop();
    else kept.push(op);
  }
  const out: TweakOp[][] = [];
  let group: TweakOp[] = [];
  const close = () => {
    for (const g of [group.filter((op) => !isWords(op)), group.filter(isWords)]) if (g.length > 0) out.push(g);
    group = [];
  };
  for (const op of kept) {
    if (isAlone(op)) {
      close();
      out.push([op]);
    } else group = [...group.filter((g) => slot(g) !== slot(op)), op];
  }
  close();
  return out;
}

interface Queued {
  op: TweakOp;
  generation: number;
  sent: boolean;
  onDone: (r: TweakResult) => void;
  onFail: (e: unknown) => void;
}

export class AdEditor {
  private state: EditState = { typed: {}, moves: {}, notice: null, saving: false };
  private listeners = new Set<() => void>();
  private chain: Promise<void> = Promise.resolve();
  private queued: Queued[] = [];
  private version = 0;
  private generation = 0;
  /** ★Something was said (a failed save, a question) while this ad was not on screen: kept, and nothing is bought, until it is opened. */
  private unseen = false;
  /** Counts the saves that did not work, so that one failing during a flush stops it. */
  private failures = 0;
  private timers = new Map<string, { id: ReturnType<typeof setTimeout>; run: () => void }>();

  constructor(
    private qc: QueryClient,
    private creativeId: string,
    private previewId: string,
  ) {}

  subscribe = (f: () => void) => {
    this.listeners.add(f);
    this.unseen = false;
    return () => void this.listeners.delete(f);
  };
  snapshot = () => this.state;

  private set(patch: Partial<EditState>) {
    if (patch.notice && this.listeners.size === 0) this.unseen = true;
    else if (patch.notice === null) this.unseen = false;
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((f) => f());
  }

  private cachedVersion(): number {
    const seen = this.qc
      .getQueriesData<CreativeView>({ queryKey: [FLOW_KEYS.creative] })
      .flatMap(([, d]) => (d?.id === this.creativeId ? d.previews.filter((p) => p.id === this.previewId).map((p) => p.layoutVersion) : []));
    return Math.max(this.version, ...seen, 0);
  }

  private later(key: string, ms: number, run: () => void) {
    const held = this.timers.get(key);
    if (held) clearTimeout(held.id);
    const go = () => {
      this.timers.delete(key);
      run();
    };
    this.timers.set(key, { id: setTimeout(go, ms), run: go });
  }

  private enqueue(op: TweakOp, onDone: (r: TweakResult) => void = () => {}, onFail: (e: unknown) => void = () => {}) {
    const item: Queued = { op, generation: this.generation, sent: false, onDone, onFail };
    this.queued.push(item);
    this.set({ saving: true });
    this.chain = this.chain.then(async () => {
      // A conflict drops what was waiting behind it; a page being left has already sent it.
      if (!item.sent && item.generation === this.generation) await this.send(item);
      this.queued = this.queued.filter((q) => q !== item);
      if (this.queued.length === 0) this.set({ saving: false });
    });
  }

  private failed(e: unknown) {
    this.failures++;
    this.set({ notice: { kind: "failed", ...refusalText(e) } });
  }

  private saved(r: TweakResult) {
    this.version = r.layoutVersion;
    showLook(this.qc, this.creativeId, this.previewId, r);
    if (!this.unseen && (this.state.notice?.kind === "conflict" || this.state.notice?.kind === "failed")) this.set({ notice: null });
  }

  private conflicted() {
    this.generation++;
    this.failures++;
    this.version = 0;
    this.timers.forEach((t) => clearTimeout(t.id));
    this.timers.clear();
    this.set({ typed: {}, moves: {}, notice: { kind: "conflict" } });
  }

  private async send(item: Queued) {
    item.sent = true;
    try {
      await this.qc.cancelQueries({ queryKey: [FLOW_KEYS.creative] });
      const r = await studioApi.tweak(this.creativeId, this.previewId, this.cachedVersion(), item.op);
      this.saved(r);
      item.onDone(r);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.code === "VERSION_CONFLICT") this.conflicted();
      else item.onFail(e);
      // Whatever is really there now.
      await this.qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
    }
  }

  /** A box was typed in: shown at once, saved a moment after the typing stops. */
  type(part: WordPart, text: string) {
    const notice = this.state.notice;
    const stale = notice && (!("part" in notice) || notice.part === part);
    this.set({ typed: { ...this.state.typed, [part]: text }, ...(stale ? { notice: null } : {}) });
    this.later(part, TYPE_WAIT_MS, () => this.words(part, text));
  }

  private words(part: WordPart, text: string, offerConfirmed?: true) {
    this.enqueue(
      { op: "words.set", part, text, ...(offerConfirmed ? { offerConfirmed } : {}) },
      () => {
        if (this.state.typed[part] !== text) return;
        const typed = { ...this.state.typed };
        delete typed[part];
        const n = this.state.notice;
        this.set({ typed, ...(n && "part" in n && n.part === part ? { notice: null } : {}) });
      },
      (e) => {
        // Typed on since: the newer words are on their way and are judged themselves.
        if (this.state.typed[part] !== text) return;
        if (e instanceof ApiError && e.code === "OFFER_NOT_IN_PLAN") this.set({ notice: { kind: "offer", part, text } });
        else if (e instanceof ApiError && e.code === TOO_LONG) this.set({ notice: { kind: "tooLong", part } });
        else this.failed(e);
      },
    );
  }

  /** "Yes, it's a real offer". */
  confirmOffer() {
    const n = this.state.notice;
    if (n?.kind !== "offer") return;
    if (n.option !== undefined) return this.act({ op: "headline.option", index: n.option, offerConfirmed: true });
    this.set({ notice: null, typed: { ...this.state.typed, [n.part]: n.text } });
    this.words(n.part, n.text, true);
  }

  private moved(part: AdPart, to: Moved | null) {
    const moves = { ...this.state.moves };
    if (to) moves[part] = { ...moves[part], ...to };
    else delete moves[part];
    this.set({ moves });
  }

  private place(key: string, part: AdPart, op: TweakOp) {
    this.enqueue(
      op,
      (r) => {
        // Moved again since: that save names the version.
        if (!this.timers.has(key) && !this.queued.some((q) => !q.sent && (q.op.op === "part.move" || q.op.op === "product.scale") && ("part" in q.op ? q.op.part : "product") === part)) this.moved(part, { version: r.layoutVersion });
      },
      (e) => {
        this.moved(part, null);
        this.failed(e);
      },
    );
  }

  /** A part was dropped (at once) or nudged with a key (after a moment). `x`, `y`: its top left, as fractions of the picture. */
  move(part: AdPart, x: number, y: number, wait = 0) {
    const key = `move-${part}`;
    this.moved(part, { x, y, version: undefined });
    const save = () => this.place(key, part, { op: "part.move", part, x, y });
    if (wait) this.later(key, wait, save);
    else save();
  }

  scale(scale: number, wait = NUDGE_WAIT_MS) {
    this.moved("product", { scale, version: undefined });
    this.later("scale", wait, () => this.place("scale", "product", { op: "product.scale", scale }));
  }

  /** The api's picture now shows what was done here. */
  settle(shown: number) {
    const moves = Object.fromEntries(Object.entries(this.state.moves).filter(([, m]) => m.version === undefined || m.version > shown)) as EditState["moves"];
    if (Object.keys(moves).length !== Object.keys(this.state.moves).length) this.set({ moves });
  }

  /** Colour, another headline, undo, start over: after whatever is still being typed. */
  act(op: TweakOp) {
    // Another headline takes the place of whatever was typed there, and of any question about it.
    if (op.op === "headline.option") this.forget("headline");
    this.pushTimers();
    // Taking it back: the boxes show the api's words again.
    if (op.op === "undo" || op.op === "reset") this.set({ typed: {}, notice: null });
    // The question about the chosen headline is answered.
    if (op.op === "headline.option" && this.state.notice?.kind === "offer" && this.state.notice.option === op.index) this.set({ notice: null });
    this.enqueue(
      op,
      () => {
        if (op.op === "undo" || op.op === "reset") this.set({ moves: {}, typed: {} });
      },
      (e) => {
        if (op.op === "headline.option" && e instanceof ApiError && e.code === "OFFER_NOT_IN_PLAN") this.set({ notice: { kind: "offer", part: "headline", text: "", option: op.index } });
        else if (op.op === "headline.option" && e instanceof ApiError && e.code === TOO_LONG) this.set({ notice: { kind: "tooLong", part: "headline" } });
        else if (!(e instanceof ApiError && e.code === "NOTHING_TO_UNDO")) this.failed(e);
      },
    );
  }

  private forget(part: WordPart) {
    const held = this.timers.get(part);
    if (held) clearTimeout(held.id);
    this.timers.delete(part);
    const typed = { ...this.state.typed };
    delete typed[part];
    const n = this.state.notice;
    this.set({ typed, ...(n && "part" in n && n.part === part ? { notice: null } : {}) });
  }

  private pushTimers() {
    for (const t of [...this.timers.values()]) {
      clearTimeout(t.id);
      t.run();
    }
  }

  /** Everything typed or moved is sent and answered. False: something is not saved. Judged by what is really unsaved, never by a notice left over from before. */
  async flush(): Promise<boolean> {
    if (this.unseen) {
      this.pushTimers();
      await this.chain;
      return false;
    }
    const before = this.failures;
    const n = this.state.notice;
    if (n?.kind === "failed" || n?.kind === "conflict") this.set({ notice: null });
    this.pushTimers();
    // Words whose save did not work are sent again (not the ones waiting on an answer, or that cannot be saved as they are).
    for (const part of WORD_PARTS) {
      const text = this.state.typed[part];
      const held = this.state.notice;
      if (text === undefined || (held && "part" in held && held.part === part)) continue;
      if (!this.queued.some((q) => q.op.op === "words.set" && q.op.part === part)) this.words(part, text);
    }
    await this.chain;
    return (
      !this.unseen &&
      this.failures === before &&
      this.state.notice?.kind !== "offer" &&
      Object.keys(this.state.typed).length === 0 &&
      Object.values(this.state.moves).every((m) => m.version !== undefined)
    );
  }

  /** The page is going away: everything not yet sent goes now, together, on the version the save in flight will leave. */
  flushNow() {
    this.pushTimers();
    const pending = this.queued.filter((q) => !q.sent && q.generation === this.generation);
    if (pending.length === 0) return;
    const inFlight = this.queued.some((q) => q.sent) ? 1 : 0;
    pending.forEach((q) => (q.sent = true));
    const after = this.chain;
    const base = this.cachedVersion() + inFlight;
    let before: Promise<unknown> = after;
    together(pending.map((q) => q.op)).forEach((ops, i) => {
      before = Promise.all([after, this.sendNow(ops, base + i, pending, before)]);
    });
  }

  private async sendNow(ops: TweakOp[], base: number, items: Queued[], after: Promise<unknown>) {
    const send = (version: number) => whileKeepalive(() => studioApi.tweak(this.creativeId, this.previewId, version, ops.length === 1 ? ops[0]! : ops));
    const mine = items.filter((q) => ops.includes(q.op));
    try {
      const r = await send(base).catch(async (e: unknown) => {
        // The page is still here and the one before did not leave the version guessed: sent again on the real one.
        if (!(e instanceof ApiError && e.code === "VERSION_CONFLICT")) throw e;
        await after;
        return send(this.cachedVersion());
      });
      this.saved(r);
      mine.forEach((q) => q.onDone(r));
    } catch (e) {
      mine.forEach((q) => q.onFail(e));
    }
  }
}

const editors = new WeakMap<QueryClient, Map<string, AdEditor>>();

export function editorFor(qc: QueryClient, creativeId: string, previewId: string): AdEditor {
  let of = editors.get(qc);
  if (!of) editors.set(qc, (of = new Map()));
  let e = of.get(previewId);
  if (!e) of.set(previewId, (e = new AdEditor(qc, creativeId, previewId)));
  return e;
}

export function useAdEditor(creativeId: string, previewId: string): { editor: AdEditor; state: EditState } {
  const qc = useQueryClient();
  const [editor] = useState(() => editorFor(qc, creativeId, previewId));
  const state = useSyncExternalStore(editor.subscribe, editor.snapshot, editor.snapshot);
  useEffect(() => {
    const leaving = () => editor.flushNow();
    window.addEventListener("pagehide", leaving);
    return () => {
      window.removeEventListener("pagehide", leaving);
      void editor.flush();
    };
  }, [editor]);
  return { editor, state };
}
