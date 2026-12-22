import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { presenceApi } from "@/lib/api/presence";
import { REVIEW_ASK_QUERY_KEY, type ReviewAskInput } from "@/lib/presence-review-ask";

/** The Ask after delivery setting for the signed-in business: one query for the Reviews page card and the Settings card, so they cannot disagree. */
export function useReviewAsk() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: REVIEW_ASK_QUERY_KEY, queryFn: () => presenceApi.reviewAsk(), staleTime: 60_000 });
  const save = useMutation({
    mutationFn: (v: ReviewAskInput) => presenceApi.setReviewAsk(v),
    onSuccess: (_r, v) => {
      // a pure switch-off says so; a save that carried channels or days says Saved
      toast.success(v.mode === "off" && v.channels === undefined && v.delayDays === undefined ? "Review requests are off." : "Saved.");
      void qc.invalidateQueries({ queryKey: REVIEW_ASK_QUERY_KEY });
    },
    onError: (err) => toast.error(err instanceof ApiError && err.message ? err.message : "Couldn't save this. Try again in a moment."),
  });
  return { q, save };
}
