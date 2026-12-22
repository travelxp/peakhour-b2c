"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { X_OUTSIDE_COPY, X_VIEWS_COPY, outsideConfirmSentence, outsideRateLine, viewsConfirmSentence, viewsLabel, xPostingErrorMessage, type XOutsidePostsStatus } from "@/lib/x-posting";

/** One status per business: switching business never shows another business's switch. */
export const xOutsideKey = (businessId: string | null) => ["x-outside-posts-status", businessId] as const;

interface ViewProps {
  status: XOutsidePostsStatus;
  busy: boolean;
  error: string | null;
  /** The confirmation is showing. */
  confirming: boolean;
  /** The switch was flipped: ON asks first (price shown, Yes / No), OFF goes straight through. */
  onToggle: (on: boolean) => void;
  onYes: () => void;
  onNo: () => void;
  /** XF: the views choice under the switch (shown only while the read is on). ON asks first (price shown, Yes / No), OFF goes straight through. */
  confirmingViews?: boolean;
  onToggleViews?: (on: boolean) => void;
  onYesViews?: () => void;
  onNoViews?: () => void;
}

/** The card, as a pure view of the api's status. */
export function XOutsidePostsCardView({ status, busy, error, confirming, onToggle, onYes, onNo, confirmingViews = false, onToggleViews, onYesViews, onNoViews }: ViewProps) {
  const rate = outsideRateLine(status);
  return (
    <Card data-testid="x-outside-card">
      <CardHeader>
        <CardTitle>{X_OUTSIDE_COPY.title}</CardTitle>
        <CardDescription>{X_OUTSIDE_COPY.intro}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!status.connected && !status.needsReconnect ? <p className="text-sm text-muted-foreground">{X_OUTSIDE_COPY.connectFirst}</p> : null}
        {status.needsReconnect ? (
          <div className="flex flex-wrap items-center justify-between gap-2" data-testid="x-outside-reconnect">
            <p className="text-sm text-muted-foreground">{X_OUTSIDE_COPY.reconnectHelp}</p>
            <Button asChild size="sm" variant="outline">
              <Link href="/dashboard/integrations">{X_OUTSIDE_COPY.reconnect}</Link>
            </Button>
          </div>
        ) : null}
        {status.connected || status.enabled ? (
          <>
            {rate ? (
              <p className="text-sm" data-testid="x-outside-price">
                {rate}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">{X_OUTSIDE_COPY.noPrice}</p>
            )}
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <Label htmlFor="x-outside-posts" className="text-sm font-medium">
                  {X_OUTSIDE_COPY.switchLabel}
                </Label>
                <p className="text-xs text-muted-foreground">{X_OUTSIDE_COPY.switchHelp}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={status.enabled ? "default" : "outline"}>{status.enabled ? "On" : "Off"}</Badge>
                {/* a price is needed to turn it ON; turning it OFF is always possible */}
                <Switch id="x-outside-posts" checked={status.enabled} disabled={busy || (!status.enabled && status.peaksPerUnit === null)} onCheckedChange={onToggle} />
              </div>
            </div>
            {/* the second choice: only under a read that is ON; off for every existing merchant */}
            {status.enabled && onToggleViews ? (
              <div className="flex flex-wrap items-start justify-between gap-2 border-t pt-3" data-testid="x-views-choice">
                <div className="space-y-0.5">
                  <Label htmlFor="x-views" className="text-sm font-medium" data-testid="x-views-label">
                    {viewsLabel(status)}
                  </Label>
                  <p className="text-xs text-muted-foreground">{X_VIEWS_COPY.help}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={status.views ? "default" : "outline"}>{status.views ? "On" : "Off"}</Badge>
                  <Switch id="x-views" checked={status.views === true} disabled={busy || (status.views !== true && status.peaksPerUnit === null)} onCheckedChange={onToggleViews} />
                </div>
              </div>
            ) : null}
          </>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive" data-testid="x-outside-error">
            {error}
          </p>
        ) : null}
      </CardContent>
      <AlertDialog open={confirming} onOpenChange={(o) => (o ? undefined : onNo())}>
        <AlertDialogContent data-testid="x-outside-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>{X_OUTSIDE_COPY.confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{outsideConfirmSentence(status)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={onNo}>{X_OUTSIDE_COPY.no}</AlertDialogCancel>
            {/* no price, no Yes: there is nothing to agree to */}
            {status.peaksPerUnit !== null ? <AlertDialogAction onClick={onYes}>{X_OUTSIDE_COPY.yes}</AlertDialogAction> : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirmingViews} onOpenChange={(o) => (o ? undefined : onNoViews?.())}>
        <AlertDialogContent data-testid="x-views-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>{X_VIEWS_COPY.confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{viewsConfirmSentence(status)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={onNoViews}>{X_OUTSIDE_COPY.no}</AlertDialogCancel>
            {status.peaksPerUnit !== null ? <AlertDialogAction onClick={onYesViews}>{X_OUTSIDE_COPY.yes}</AlertDialogAction> : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

/** The container: reads the status, asks before turning the read on, re-reads after every change. */
export function XOutsidePostsCard() {
  const businessId = useAuth().business?._id ?? null;
  const queryKey = xOutsideKey(businessId);
  const query = useQuery({ queryKey, queryFn: () => api.get<XOutsidePostsStatus>("/v1/x/content/posting/outside-posts"), staleTime: 30_000 });
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmingViews, setConfirmingViews] = useState(false);

  if (!query.data) {
    if (query.isError) {
      return (
        <Card data-testid="x-outside-load-error">
          <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-6">
            <p role="alert" className="text-sm text-destructive">
              {X_OUTSIDE_COPY.loadFailed}
            </p>
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      );
    }
    return null;
  }

  /** `{ enabled }` is the read switch; `{ views }` (lane XF) the choice under it. One per call: each is saved and answered on its own. */
  async function save(body: { enabled: boolean } | { views: boolean }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await api.put<XOutsidePostsStatus>("/v1/x/content/posting/outside-posts", body);
      // the answer IS the new status: show it at once, then confirm with a read
      if (saved && typeof saved === "object" && typeof (saved as { enabled?: unknown }).enabled === "boolean") qc.setQueryData(queryKey, saved);
      // no usable status in the answer: the save worked, so show the switch as asked (never the old value)
      else qc.setQueryData<XOutsidePostsStatus>(queryKey, (old) => (old ? ("views" in body ? { ...old, views: body.views } : { ...old, enabled: body.enabled, ...(body.enabled ? {} : { views: false }) }) : old));
      // the channel page lists (or stops listing) these posts: read it again
      void qc.invalidateQueries({ queryKey: ["channel-page"] });
    } catch (err) {
      setError(xPostingErrorMessage(err));
    } finally {
      // a read that fails is said, not hidden behind the old switch
      const again = await query.refetch().catch(() => null);
      if (!again || again.isError) setError((e) => e ?? X_OUTSIDE_COPY.refreshFailed);
      setBusy(false);
    }
  }

  const setEnabled = (enabled: boolean) => save({ enabled });
  return (
    <XOutsidePostsCardView
      status={query.data}
      busy={busy}
      error={error}
      confirming={confirming}
      onToggle={(on) => (on ? setConfirming(true) : void setEnabled(false))}
      onYes={() => {
        if (query.data?.peaksPerUnit === null) return;
        setConfirming(false);
        void setEnabled(true);
      }}
      onNo={() => setConfirming(false)}
      confirmingViews={confirmingViews}
      onToggleViews={(on) => (on ? setConfirmingViews(true) : void save({ views: false }))}
      onYesViews={() => {
        if (query.data?.peaksPerUnit === null) return;
        setConfirmingViews(false);
        void save({ views: true });
      }}
      onNoViews={() => setConfirmingViews(false)}
    />
  );
}
