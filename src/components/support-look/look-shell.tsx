"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Eye, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useLookState } from "@/hooks/use-look-state";
import { HOME_ROUTE } from "@/lib/nav-home";
import { LOOK_ONLY_MESSAGE, isLookPage, type LookEnded } from "@/lib/support-look";
import { checkLook, endLook, lookIsOver, onLookPress, openLookPage } from "@/lib/support-look-run";
import { ticketLabel } from "@/lib/support/words";

/** What Peakhour support sees around a merchant's Dashboard (See as merchant, approved 2026-12-29). In every other tab these draw nothing. */

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The bar on top of every page of a look. */
export function LookBar() {
  const look = useLookState();
  const info = look.phase === "on" ? look.info : null;
  const endsAt = info?.endsAt;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= endsAt) lookIsOver("time");
    }, 1000);
    return () => clearInterval(timer);
  }, [endsAt]);
  const active = look.phase === "on";
  useEffect(() => {
    if (!active) return;
    const check = setInterval(checkLook, 10_000);
    onLookPress(() => toast(LOOK_ONLY_MESSAGE, { id: "look-only" }));
    return () => {
      clearInterval(check);
      onLookPress(null);
    };
  }, [active]);
  if (!info || !endsAt) return null;
  return (
    <div role="region" aria-label="You are looking at a merchant's Dashboard" data-slot="look-bar" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 bg-foreground px-4 py-2 text-sm text-background sm:px-6">
      <Eye aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 basis-56">
        <b>{info.businessName}, as the merchant sees it.</b> You can only look. {info.allowedByName ? `Allowed by ${info.allowedByName}, ` : ""}
        ticket {ticketLabel(info.ticketNumber)}.{info.linkedinLeftOut ? " LinkedIn is not shown." : ""}
      </span>
      <b className="tabular-nums">{clock(endsAt - now)} left</b>
      <Button size="sm" variant="secondary" onClick={() => void endLook()}>
        End now
      </Button>
    </div>
  );
}

const ENDED: Record<LookEnded, (name: string) => string> = {
  time: () => "Your 15 minutes are over.",
  staff: () => "You ended this look.",
  merchant: (name) => `${name} ended access.`,
  ticket: () => "The ticket was closed, so access ended.",
  access: () => "You no longer have access to the CMS.",
  unknown: () => "This look is over.",
};

/** Takes the place of the whole Dashboard once the look is over. */
export function LookOver() {
  const look = useLookState();
  if (look.phase !== "over") return null;
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="space-y-4 text-center">
        <h1 className="font-display text-lg font-semibold">{ENDED[look.why](look.businessName ?? "The merchant")}</h1>
        {look.back ? (
          <Button asChild>
            <a href={look.back}>Back to {look.businessName ?? "the merchant"}</a>
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">You can close this tab.</p>
        )}
      </div>
    </main>
  );
}

function Closed() {
  return (
    <div className="mx-auto w-full max-w-xl space-y-2 rounded-lg border border-dashed p-6 text-center">
      <Lock aria-hidden className="mx-auto size-5 text-muted-foreground" />
      <h1 className="font-display text-base font-semibold">Closed to staff</h1>
      <p className="text-sm text-muted-foreground">This page can hold customers’ details, messages, files or LinkedIn data, or it only makes changes.</p>
      <Button asChild size="sm" variant="outline">
        <Link href={HOME_ROUTE}>Go to Home</Link>
      </Button>
    </div>
  );
}

/**
 * The page itself. ★During a look it is drawn only after the server has put it on the record, also when everything on it is already in this tab.
 */
export function LookPage({ children }: { children: React.ReactNode }) {
  const look = useLookState();
  const pathname = usePathname() ?? "";
  if (look.phase === "off") return children;
  if (look.phase === "over" || !look.info) return null;
  if (!isLookPage(look.info, pathname)) return <Closed />;
  return (
    <Recorded key={pathname}>{children}</Recorded>
  );
}

function Recorded({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<"asking" | "open" | "closed" | "failed">("asking");
  const ask = useCallback(() => {
    let left = false;
    void openLookPage().then((s) => {
      if (!left) setState(s);
    });
    return () => {
      left = true;
    };
  }, []);
  useEffect(ask, [ask]);
  if (state === "open") return children;
  if (state === "closed") return <Closed />;
  if (state === "asking") return <p role="status" className="text-sm text-muted-foreground">Opening…</p>;
  return (
    <div role="alert" className="space-y-3 text-sm">
      <p>We couldn’t record this, so it stays closed. Try again.</p>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setState("asking");
          ask();
        }}
      >
        Try again
      </Button>
    </div>
  );
}
