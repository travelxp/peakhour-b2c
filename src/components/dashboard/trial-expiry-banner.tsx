"use client";

import { useRoleNote } from "@/hooks/use-role-abilities";
import { useState } from "react";
import Link from "next/link";
import { Clock, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { useDashboardOrg, useExtendTrial } from "@/hooks/use-dashboard-org";
import { activeBusiness, trialWarningDays } from "@/lib/plan-status";
import { useAuth } from "@/providers/auth-provider";

import { formatInBusinessZone, DATE_FULL } from "@/lib/zoned-format";
/**
 * Surfaces when a trial is within the final 3 days. Includes a single
 * one-click "Extend by 7 days" CTA when the customer's self-serve
 * allowance is unused, and always a "Buy a plan" link: when the Suite
 * trial ends the business holds no plan until it buys (billing plan D19),
 * so buying, not contacting us, is how it continues. Dismissible — the dismissal lives in
 * component state. The dashboard layout in Next.js app-router
 * persists across in-app navigations, so dismissal effectively holds
 * for the rest of the browser session and returns on full page reload
 * / re-login. A sticky "remind me tomorrow" with TTL would need
 * localStorage and is deliberately out-of-scope for v1.
 *
 * Hidden completely when:
 *   - the active business is not on its own trial (`trialWarningDays`)
 *   - trial active but more than 3 days remain
 *   - user has dismissed it in this session
 *   - data is still loading (no flash)
 */
const WARNING_WINDOW_DAYS = 3;

export function TrialExpiryBanner() {
  const { data, isLoading } = useDashboardOrg();
  // The ACTIVE business's coverage: the summary's trial is the first
  // business's, not necessarily this one's (`trialWarningDays`).
  const { entitlements, business } = useAuth();
  const extend = useExtendTrial();
  const roleNote = useRoleNote("manage", "extend the trial");
  const [dismissed, setDismissed] = useState(false);

  if (isLoading || dismissed) return null;
  const days = trialWarningDays(data, activeBusiness(entitlements, business), WARNING_WINDOW_DAYS);
  if (days === null) return null;

  const alreadyExtended = data?.subscription?.selfServeExtensionUsed === true;

  const handleExtend = () => {
    extend.mutate(undefined, {
      onSuccess: (res) => {
        toast.success(
          `Trial extended by ${res.addedDays} days`,
          {
            description: `New end date: ${formatInBusinessZone(res.trialEndsAt, undefined, DATE_FULL)}`,
          }
        );
      },
      onError: (err: ApiError) => {
        // ApiError carries a server-side `code` string mirroring the
        // backend's error taxonomy. Map known codes to user-facing
        // messages; fall through to a generic fallback so a new
        // server-side code never produces a silent failure.
        const code = err.code;
        if (code === "EXTENSION_ALREADY_USED") {
          toast.error("Extension already used", {
            description: "Reach out to hello@peakhour.ai for further help.",
          });
        } else if (code === "NOT_TRIALING") {
          toast.error("Trial ended", {
            description:
              "Your trial has ended — contact hello@peakhour.ai to discuss next steps.",
          });
        } else if (code === "EXTENSION_RACE") {
          toast.info("State changed", {
            description: "Refreshing the latest trial state…",
          });
        } else {
          toast.error("Could not extend trial", {
            description: err.message ?? "Try again or contact support.",
          });
        }
      },
    });
  };

  // Tier-up the visual urgency as days run out. Day 3 = soft amber;
  // days ≤1 = stronger red so the warning isn't easy to ignore on the
  // last day.
  const critical = days <= 1;
  const wrapClass = critical
    ? "border-destructive/30 bg-destructive/10 text-destructive-on-tint"
    : "border-warning/30 bg-warning/10 text-warning-on-tint";

  return (
    // Critical (≤1 day) bumps the ARIA role to `alert` so assistive
    // tech announces it immediately; the soft amber band (2-3 days
    // remaining) stays at `status` to avoid interrupting users who
    // are mid-flow but still benefit from a visible heads-up.
    <div
      className={`flex flex-col gap-2 rounded-lg border px-4 py-3 sm:flex-row sm:items-center sm:gap-3 ${wrapClass}`}
      role={critical ? "alert" : "status"}
      aria-live={critical ? "assertive" : "polite"}
    >
      {critical ? (
        <AlertTriangle className="size-4 shrink-0" />
      ) : (
        <Clock className="size-4 shrink-0" />
      )}
      <div className="flex-1 text-sm">
        <span className="font-medium">
          Your trial ends in {days} day{days === 1 ? "" : "s"}.
        </span>{" "}
        {alreadyExtended ? (
          <span>
            You&apos;ve used your one-time extension. Buy a plan to keep
            using Peakhour after it ends.
          </span>
        ) : (
          <span>Extend by 7 days, no questions asked, or buy a plan now.</span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant={alreadyExtended ? "default" : "outline"} asChild>
          <Link href="/dashboard/settings/billing">Buy a plan</Link>
        </Button>
        {!alreadyExtended ? (
          <Button
            size="sm"
            variant="default"
            onClick={handleExtend}
            disabled={extend.isPending || roleNote !== null}
            title={roleNote ?? undefined}
          >
            {extend.isPending ? "Extending…" : "Extend 7 days"}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss"
        >
          Dismiss
        </Button>
      </div>
    </div>
  );
}
