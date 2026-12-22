"use client";

import { Loader2 } from "lucide-react";
import { RoleFence } from "@/components/role-fence";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/console/status-pill";
import { useTestOrder } from "@/hooks/use-test-order";

/**
 * "Send a test order · free". ★It creates no order, event or conversion and sends nothing to any ad channel: it
 * checks where a real order would be stopped and says so. Nothing is charged.
 */
export function TestOrderButton() {
  const test = useTestOrder();
  const result = test.data;
  return (
    <div className="space-y-2">
      <RoleFence needs="edit" what="send a test order" className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => test.mutate()} disabled={test.isPending}>
          {test.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Send a test order · free
        </Button>
        <span className="text-sm text-muted-foreground">Checks the way an order takes. No real order is made and nothing is sent to your ads.</span>
      </RoleFence>
      {test.isError && <p role="alert" className="text-sm text-destructive">The test could not be run just now. Try again in a moment.</p>}
      {result && (
        <section aria-label="Test order result" className="rounded-lg border bg-card p-3 text-sm">
          <p className="font-medium">{result.message}</p>
          <ul className="mt-2 divide-y">
            {result.steps.map((s) => (
              <li key={s.key} className="flex flex-wrap items-center gap-2 py-1.5">
                <StatusPill tone={s.ok ? "ok" : s.unsure ? "med" : "high"}>{s.ok ? "Ready" : s.unsure ? "Not yet known" : "Stopped"}</StatusPill>
                <span className="font-medium">{s.label}</span>
                <span className="text-muted-foreground">{s.detail}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
