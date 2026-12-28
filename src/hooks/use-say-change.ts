import { useCallback, useState } from "react";
import type { SayAnswer } from "@/components/studio/say-change";
import { useTypedChange } from "@/hooks/use-studio-flow";
import type { PressReceipts, PreviewView } from "@/lib/api/creative-studio";
import { typedRefusal, type StudioRefusal } from "@/lib/studio-flow";

/** "Say what to change" for one preview: what is typed, whether it is being read, and what came of it. */
export interface SayState {
  text: string;
  pending: boolean;
  refusal?: StudioRefusal;
  answer?: SayAnswer;
  /** The priced step of another background is open, and the place it was asked for with. */
  bgOpen: boolean;
  bgScene?: string;
}

const EMPTY: SayState = { text: "", pending: false, bgOpen: false };

/**
 * ★Kept by the PAGE, one entry per preview, never by the panel: the panel goes away when another preview is opened, and a request that was charged must still have its
 * answer (and its Undo) when the merchant comes back.
 */
export function useSayChange(creativeId: string) {
  const { mutateAsync } = useTypedChange(creativeId);
  const [all, setAll] = useState<Record<string, SayState>>({});
  const [off, setOff] = useState(false);
  const patch = useCallback((previewId: string, change: Partial<SayState>) => setAll((s) => ({ ...s, [previewId]: { ...(s[previewId] ?? EMPTY), ...change } })), []);

  const say = async (preview: Pick<PreviewView, "id" | "layoutVersion">, text: string, receipts: PressReceipts): Promise<void> => {
    patch(preview.id, { pending: true, refusal: undefined });
    try {
      const r = await mutateAsync({ previewId: preview.id, baseVersion: preview.layoutVersion, text, receipts });
      patch(preview.id, {
        text: "",
        pending: false,
        answer: { changed: r.changed, left: r.left, background: r.background, layoutVersion: r.look?.layoutVersion ?? preview.layoutVersion + (r.changed.length > 0 ? 1 : 0) },
        ...(r.background ? { bgOpen: true, bgScene: r.backgroundScene ?? undefined } : {}),
      });
    } catch (e) {
      const refusal = typedRefusal(e);
      if (refusal.tone === "not_released") setOff(true);
      patch(preview.id, { pending: false, ...(refusal.tone === "not_released" ? {} : { refusal }) });
    }
  };

  return { of: (previewId: string): SayState => all[previewId] ?? EMPTY, anyPending: Object.values(all).some((s) => s.pending), off, patch, say };
}

export type SayChangeApi = ReturnType<typeof useSayChange>;
