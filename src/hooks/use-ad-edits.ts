"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { ApiError, whileKeepalive } from "@/lib/api";
import { studioApi, type AdPart, type CreativeView, type TweakOp, type TweakResult } from "@/lib/api/creative-studio";
import { FLOW_KEYS, showLook } from "@/hooks/use-studio-flow";

/**
 * The free edits of one designed ad. ★One save at a time, each made against the version the one before it left, so two edits never race each other; typing is held back a
 * moment; what is still unsaved is sent when the screen or the page is left. It lives beside the screen, not in it, so leaving the screen loses nothing.
 */

export type WordPart = "headline" | "offer";

export const TYPE_WAIT_MS = 700;
export const NUDGE_WAIT_MS = 400;

export type EditNotice =
  | { kind: "offer"; part: WordPart; text: string }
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

const TOO_LONG = /TOO_LONG|TOO_SMALL|WONT_FIT|DOES_NOT_FIT/;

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
  private timers = new Map<string, { id: ReturnType<typeof setTimeout>; run: () => void }>();

  constructor(
    private qc: QueryClient,
    private creativeId: string,
    private previewId: string,
  ) {}

  subscribe = (f: () => void) => {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  };
  snapshot = () => this.state;

  private set(patch: Partial<EditState>) {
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

  private async send(item: Queued) {
    item.sent = true;
    try {
      await this.qc.cancelQueries({ queryKey: [FLOW_KEYS.creative] });
      const r = await studioApi.tweak(this.creativeId, this.previewId, this.cachedVersion(), item.op);
      this.version = r.layoutVersion;
      showLook(this.qc, this.creativeId, this.previewId, r);
      if (this.state.notice?.kind === "conflict" || this.state.notice?.kind === "failed") this.set({ notice: null });
      item.onDone(r);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.code === "VERSION_CONFLICT") {
        this.generation++;
        this.version = 0;
        this.timers.forEach((t) => clearTimeout(t.id));
        this.timers.clear();
        this.set({ typed: {}, moves: {}, notice: { kind: "conflict" } });
      } else item.onFail(e);
      // Whatever is really there now.
      await this.qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
    }
  }

  /** A box was typed in: shown at once, saved a moment after the typing stops. */
  type(part: WordPart, text: string) {
    const notice = this.state.notice;
    this.set({ typed: { ...this.state.typed, [part]: text }, ...(notice && "part" in notice && notice.part === part ? { notice: null } : {}) });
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
        else if (e instanceof ApiError && TOO_LONG.test(e.code)) this.set({ notice: { kind: "tooLong", part } });
        else this.set({ notice: { kind: "failed", ...(e instanceof ApiError && e.status > 0 && e.status < 500 ? { message: e.message } : {}) } });
      },
    );
  }

  /** "Yes, it's a real offer". */
  confirmOffer() {
    const n = this.state.notice;
    if (n?.kind !== "offer") return;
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
        this.set({ notice: { kind: "failed", ...(e instanceof ApiError && e.status > 0 && e.status < 500 ? { message: e.message } : {}) } });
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
    this.pushTimers();
    // Taking it back: the boxes show the api's words again.
    if (op.op === "undo" || op.op === "reset") this.set({ typed: {}, notice: null });
    this.enqueue(
      op,
      () => {
        if (op.op === "undo" || op.op === "reset") this.set({ moves: {}, typed: {} });
      },
      (e) => this.set({ notice: { kind: "failed", ...(e instanceof ApiError && e.status > 0 && e.status < 500 ? { message: e.message } : {}) } }),
    );
  }

  private pushTimers() {
    for (const t of [...this.timers.values()]) {
      clearTimeout(t.id);
      t.run();
    }
  }

  /** Everything typed or moved is sent and answered. False: something is not saved (an offer to confirm, or a save that failed). */
  async flush(): Promise<boolean> {
    this.pushTimers();
    await this.chain;
    const kind = this.state.notice?.kind;
    return kind !== "offer" && kind !== "failed" && kind !== "conflict";
  }

  /** The page is going away: everything not yet sent goes now, each against the version the one before it will leave. */
  flushNow() {
    this.pushTimers();
    const inFlight = this.queued.filter((q) => q.sent).length;
    let version = this.cachedVersion() + inFlight;
    for (const q of this.queued) {
      if (q.sent || q.generation !== this.generation) continue;
      q.sent = true;
      const base = version++;
      void whileKeepalive(() => studioApi.tweak(this.creativeId, this.previewId, base, q.op)).catch(() => undefined);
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
