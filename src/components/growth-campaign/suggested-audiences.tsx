"use client";

import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { RoleFence } from "@/components/role-fence";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/console/page-states";
import { useAddSuggestedAudience, useSuggestedAudiences } from "@/hooks/use-audience-library";
import { kindLabel } from "@/lib/audience-library-rules";

/**
 * "Suggested by Peakhour": the audiences the engine already worked out for this business and it has not added. ★ADD KEEPS ONE IN THE LIBRARY AND NOTHING ELSE:
 * no audience is created on any channel and nothing is charged; a channel gets it only when a campaign that uses it starts.
 */
export function SuggestedAudiences() {
  const q = useSuggestedAudiences();
  const add = useAddSuggestedAudience();
  if (q.isPending) return null;
  if (q.isError) return <ErrorState what="the audiences Peakhour suggests" onRetry={() => void q.refetch()} />;
  const sets = q.data?.sets ?? [];
  if (sets.length === 0) return null;
  const adding = add.isPending ? add.variables : null;
  return (
    <section aria-labelledby="suggested-h" className="rounded-lg border bg-card">
      <h2 id="suggested-h" className="px-4 pt-3 font-display text-base font-semibold">Suggested by Peakhour</h2>
      <p className="px-4 text-sm text-muted-foreground">Worked out from what Peakhour knows about your business. Adding keeps one in your library; nothing is created on a channel until a campaign uses it.</p>
      <ul className="divide-y">
        {sets.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="font-medium">{s.name}</p>
              <p className="text-sm text-muted-foreground">{kindLabel(s.kind)}{s.description ? ` · ${s.description}` : ""}</p>
            </div>
            <RoleFence needs="edit" what="add an audience" className="shrink-0" hideNote>
              <Button
                size="sm"
                variant="outline"
                disabled={add.isPending}
                onClick={() =>
                  add.mutate(s.id, {
                    onSuccess: (r) => toast.success(r.alreadySaved ? "Already in your library." : "Added to your library."),
                    onError: () => toast.error("Could not add that audience. Nothing was changed."),
                  })
                }
              >
                {adding === s.id && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Add
              </Button>
            </RoleFence>
          </li>
        ))}
      </ul>
    </section>
  );
}
