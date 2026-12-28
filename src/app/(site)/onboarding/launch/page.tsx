"use client";

import { useEffect, useMemo, useState } from "react";
import { displayBusinessName } from "@/lib/business-name";
import { useRouter } from "next/navigation";
import { useAuth } from "@/providers/auth-provider";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ArrowRight, Check } from "lucide-react";
import { SetupCard, SetupHead, SetupSpinner, setupMainButton } from "@/components/onboarding/setup-parts";
import { cn } from "@/lib/utils";
import { HOME_ROUTE } from "@/lib/nav-home";

interface DiscoveryStatus {
  status: "pending" | "running" | "done" | "failed";
  currentPhase: "tech_stack" | "footprint" | "recommendations" | null;
  phasesCompleted: string[];
  attempts: number;
  lastError: string | null;
  finishedAt: string | null;
  updatedAt: string | null;
}

const PHASES: Array<{
  id: "tech_stack" | "footprint" | "recommendations";
  label: string;
  description: string;
}> = [
  {
    id: "tech_stack",
    label: "Looking up your website",
    description: "Detecting how your site is built: WordPress, Shopify, Webflow, you name it.",
  },
  {
    id: "footprint",
    label: "Finding your other profiles",
    description: "Searching the web for the rest of your accounts so you don't have to type them all in.",
  },
  {
    id: "recommendations",
    label: "Picking your best places to grow",
    description: "Choosing two or three platforms that actually fit what you do.",
  },
];

const POLL_INTERVAL_MS = 3000;

export default function LaunchPage() {
  const router = useRouter();
  const { org, refreshUser } = useAuth();
  // Read sessionStorage in the initializer so we don't render the
  // "We're working on it" hero for one tick before redirecting a
  // returning user. Guard `typeof window` for SSR safety even though
  // this is a client component (RSC could hydrate it).
  const [jobId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return sessionStorage.getItem("onboarding:jobId");
  });
  const [status, setStatus] = useState<DiscoveryStatus | null>(null);
  const [pollError, setPollError] = useState("");

  // Returning users (no active jobId in this tab, OR onboarding already
  // marked complete and a long time has passed) go straight to the
  // dashboard. The latter handles the case where a stale jobId persists
  // in sessionStorage from a prior session whose job has been TTL'd.
  useEffect(() => {
    if (!jobId) {
      router.replace(HOME_ROUTE);
    }
  }, [jobId, router]);

  // Poll discovery status every 3 seconds while the job is alive
  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout>;

    const tick = async () => {
      try {
        const r = await api.get<DiscoveryStatus>(
          `/v1/onboarding/discovery-status?jobId=${jobId}`,
        );
        if (cancelled) return;
        setStatus(r);
        setPollError("");
        // Stop polling on terminal states
        if (r.status === "done" || r.status === "failed") return;
        timeoutId = setTimeout(tick, POLL_INTERVAL_MS);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          // Job not found. If we've already seen a terminal status the
          // job has just been TTL'd — show the success/failed screen
          // we already have. Otherwise it's a stale jobId; clear and
          // bounce to the dashboard.
          if (status?.status === "done" || status?.status === "failed") return;
          sessionStorage.removeItem("onboarding:jobId");
          router.replace(HOME_ROUTE);
          return;
        }
        setPollError(
          err instanceof ApiError ? err.message : "Couldn't check progress.",
        );
        // On transient error, retry — but back off slightly
        timeoutId = setTimeout(tick, POLL_INTERVAL_MS * 2);
      }
    };
    tick();

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
    // status is read inside tick() to disambiguate "TTL'd after success"
    // from "stale jobId, never seen success" — we intentionally don't
    // depend on it (would restart polling on every status change).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, router]);

  const isDone = status?.status === "done";
  const isFailed = status?.status === "failed";

  // When we transition to terminal — refresh user so any auth-side flags
  // (onboarding.steps.discoveryJobCompleted) reflect on the dashboard.
  useEffect(() => {
    if (isDone || isFailed) {
      refreshUser().catch(() => { /* non-critical */ });
    }
  }, [isDone, isFailed, refreshUser]);

  // ★NOTHING IS GENERATED HERE (owner, 2026-11-04: no charge without the merchant's say-so). This page used to start the
  //  LinkedIn suggested-drafts generation itself when discovery finished, which spent the merchant's Peaks on an action they
  //  never asked for. The LinkedIn dashboard's suggested-drafts panel was removed with the channel pages rebuild; any future generation stays behind an explicit button.

  const completedSet = useMemo(
    () => new Set(status?.phasesCompleted ?? []),
    [status?.phasesCompleted],
  );

  return (
    <div className="space-y-3.5">
      <SetupHead
        title={isDone ? "You're all set" : isFailed ? "We hit a snag" : "We're working on it"}
        note={
          // ★THE BRAND LINE, AND THIS IS THE SLOT IT WAS WRITTEN FOR. It is a
          // payoff, not a descriptor: it explains the NAME rather than the
          // offering, so it teaches a first-time owner nothing about what the
          // product does — which is why the sidebar carries "The AI business
          // platform" instead. Here it is read ONCE, at the moment setup
          // succeeds, where a flourish lands and cannot wear out. Shown only on
          // `isDone` for the same reason: it would be glib over a failure and
          // premature over a progress bar.
          isDone && <p className="text-sm font-semibold text-brand-label">Every hour is Peakhour.</p>
        }
      >
        {isDone
          ? // ★THE NAME IS PRETTIFIED AND THE BRAND IS CAPITALISED. Onboarding
            // saves whatever the pasted link resolved to, so this greeted
            // people as "quests.travel" — and it spelled its own product
            // "peakhour" while doing it. Same helper the Overview greeting
            // uses, so the two cannot drift.
            `Welcome to Peakhour, ${displayBusinessName(org?.name) || "friend"}. Your dashboard is ready.`
          : isFailed
            ? "Don't worry, you can still use the dashboard. We'll try again automatically."
            : "Feel free to close this tab. We'll keep going in the background."}
      </SetupHead>

      <SetupCard>
        <div>
          <h2 className="font-display text-base font-semibold">What we&apos;re doing</h2>
          <p className="text-[13px] text-muted-foreground">Three quick steps. They usually finish in under a minute.</p>
        </div>
        <div className="divide-y">
          {PHASES.map((phase) => {
            const isComplete = completedSet.has(phase.id);
            const isCurrent = !isComplete && status?.currentPhase === phase.id;
            return (
              <PhaseRow
                key={phase.id}
                label={phase.label}
                description={phase.description}
                state={
                  isComplete ? "done" : isCurrent ? "running" : "pending"
                }
              />
            );
          })}
        </div>
        {pollError && (
          <p role="status" className="text-xs text-warning-on-tint">
            {pollError} (retrying)
          </p>
        )}
        <Button
          className={cn(setupMainButton, "w-full")}
          onClick={() => {
            sessionStorage.removeItem("onboarding:jobId");
            router.push(HOME_ROUTE);
          }}
        >
          {isDone ? "Open my dashboard" : "Take me to my dashboard"}
          <ArrowRight aria-hidden="true" />
        </Button>
      </SetupCard>
    </div>
  );
}

const PHASE_STATE_WORD = { done: "Done", running: "Working on it", pending: "Not started" } as const;

function PhaseRow({
  label,
  description,
  state,
}: {
  label: string;
  description: string;
  state: "pending" | "running" | "done";
}) {
  return (
    <div className="flex items-start gap-3 py-3 first:pt-0">
      <span
        aria-hidden="true"
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full",
          state === "done" ? "bg-success-on-tint text-background" : "border-[1.5px]",
        )}
      >
        {state === "done" && <Check className="size-3.5" />}
        {state === "running" && <SetupSpinner className="size-[15px] text-brand-label" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", state === "pending" ? "font-medium text-muted-foreground" : "font-semibold")}>
          {label}
          <span className="sr-only">: {PHASE_STATE_WORD[state]}</span>
        </p>
        <p className="text-[13px] text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}
