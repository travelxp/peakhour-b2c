"use client";

/**
 * Google callouts on Growth › Campaigns › Ad creatives: list, add and remove the CALLOUT assets linked to the Google Ads account
 * (carried over from the old Google panel's callouts card).
 *
 * ★THE POLICY CHECK SPEAKS BEFORE ANYTHING IS ADDED. The api checks the text against Google's ad policies first: a block is said and
 * nothing is created; a warning is said, and "Add anyway" sends it again with the merchant's acceptance. The same text twice is one
 * callout. ★ACCOUNT LEVEL ONLY: the copy says where campaign callouts live.
 *
 * Nothing is added or removed in an account the business has not enabled (the list still reads).
 */
import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { RoleFence } from "@/components/role-fence";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { googleAdsApi, type GoogleAdAccount, type GoogleCallout, type GoogleCalloutAdded } from "@/lib/api/google-ads";
import {
  GOOGLE_CALLOUTS_ACCOUNT_LEVEL_NOTE,
  GOOGLE_CALLOUTS_INTRO,
  GOOGLE_CALLOUT_CHECK_NOTE,
  GOOGLE_CALLOUT_LENGTH_HINT,
  GOOGLE_CALLOUT_ONE_LINE,
  googleCalloutAddedByGoogle,
  googleCalloutAddedSentence,
  googleCalloutErrorMessage,
  googleCalloutLength,
  googleCalloutMayHaveBeenAdded,
  googleCalloutNeedsReconnect,
  googleCalloutPolicyWarning,
  googleCalloutRemoveConfirmation,
  googleCalloutStatusIsProblem,
  googleCalloutStatusLabel,
  googleCalloutsState,
} from "@/lib/google-callouts-view";
import { useAuth } from "@/providers/auth-provider";
import { GoogleAccountScope } from "./google-account-scope";

const STALE_MS = 60_000;

/** The Ad creatives tab's Google callouts section. Shows nothing when Google Ads is not connected. */
export function GoogleCallouts() {
  return (
    <GoogleAccountScope quiet>
      {({ account, pauseOnly }) => (
        <section aria-labelledby="google-callouts-h" className="space-y-3 rounded-lg border bg-card p-4" data-slot="google-callouts">
          <header className="space-y-1">
            <h2 id="google-callouts-h" className="flex items-center gap-2 font-display text-base font-semibold">
              <ChannelLogo channel="google" size={16} /> Google callouts
            </h2>
            <p className="text-sm text-muted-foreground">{GOOGLE_CALLOUTS_INTRO}</p>
            <p className="text-xs text-muted-foreground">{GOOGLE_CALLOUTS_ACCOUNT_LEVEL_NOTE}</p>
          </header>
          <CalloutsBody account={account} pauseOnly={pauseOnly} />
        </section>
      )}
    </GoogleAccountScope>
  );
}

function CalloutsBody({ account, pauseOnly }: { account: GoogleAdAccount; pauseOnly: boolean }) {
  const queryClient = useQueryClient();
  const { business } = useAuth();
  // ★BUSINESS-SCOPED: a session that switches business must not see the last one's callouts.
  const queryKey = ["google-callouts", business?._id ?? "none", account.id];
  const query = useQuery({
    queryKey,
    queryFn: () => googleAdsApi.listCallouts(account.id),
    enabled: !!business,
    retry: false,
    staleTime: STALE_MS,
  });
  const state = googleCalloutsState({ data: query.data, isError: query.isError, fetchStatus: query.fetchStatus });

  const [text, setText] = React.useState("");
  // The warning the policy check gave for exactly this text; editing the text clears it.
  const [warning, setWarning] = React.useState<{ text: string; message: string } | null>(null);
  // `mayExist`: the api could not confirm the add (CALLOUT_UNCONFIRMED). Said as a warning, never a failure.
  const [addError, setAddError] = React.useState<{ message: string; mayExist: boolean } | null>(null);
  const [removing, setRemoving] = React.useState<GoogleCallout | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  // EVERY remove in flight, not only the latest: a second removal must not re-enable the first's button.
  const [removingIds, setRemovingIds] = React.useState<ReadonlySet<string>>(() => new Set());
  const length = googleCalloutLength(text);

  // ★THE KEY RIDES WITH THE REQUEST: a business switched mid-request never caches into the new one's key.
  const add = useMutation<GoogleCalloutAdded, unknown, { key: readonly unknown[]; text: string; acceptWarning: boolean }>({
    mutationFn: (v) => googleAdsApi.addCallout(account.id, v.text, v.acceptWarning),
    onMutate: () => setAddError(null),
    onSuccess: (res, v) => {
      // Only the text that was sent: what the merchant typed while the check ran is kept.
      setText((now) => (now.trim() === v.text ? "" : now));
      setWarning(null);
      toast.success(googleCalloutAddedSentence(res));
    },
    onError: (err, v) => {
      const warned = googleCalloutPolicyWarning(err);
      if (warned) {
        setWarning({ text: v.text, message: warned });
        return;
      }
      // A failed "Add anyway" retires the old warning: a block must not sit beside an active "Add anyway".
      setWarning(null);
      setAddError({ message: googleCalloutErrorMessage(err, "We couldn't add that callout. Try again in a moment."), mayExist: googleCalloutMayHaveBeenAdded(err) });
    },
    onSettled: (_res, _err, v) => void queryClient.invalidateQueries({ queryKey: v.key }),
  });

  const remove = useMutation<{ removed: boolean }, unknown, { key: readonly unknown[]; callout: GoogleCallout }>({
    mutationFn: (v) => googleAdsApi.removeCallout(account.id, v.callout.assetId),
    onMutate: (v) => setRemovingIds((ids) => new Set(ids).add(v.callout.assetId)),
    onSuccess: (res, v) => toast.success(res.removed ? `Removed “${v.callout.text}”.` : `“${v.callout.text}” was already removed.`),
    onError: (err) => toast.error(googleCalloutErrorMessage(err, "We couldn't remove that callout. Try again in a moment.")),
    onSettled: (_res, _err, v) => {
      setRemovingIds((ids) => {
        const next = new Set(ids);
        next.delete(v.callout.assetId);
        return next;
      });
      void queryClient.invalidateQueries({ queryKey: v.key });
    },
  });

  const busy = add.isPending;
  const warnedHere = warning && warning.text === text.trim() ? warning : null;
  // Not while this text's warning is shown: "Check and add" would re-run the check for the same answer; "Add anyway" is the way on.
  const canAdd = !pauseOnly && !busy && !warnedHere && !length.empty && !length.over && !length.multiline && state.kind !== "loading" && state.kind !== "error" && state.kind !== "offline";
  const removeConfirmation = removing ? googleCalloutRemoveConfirmation(removing.text) : null;

  return (
    <RoleFence needs="edit" what="change callouts" className="space-y-4">
      {state.kind === "loading" ? <LoadingState shape="list" label="Loading your callouts" /> : null}
      {state.kind === "offline" ? <p className="text-sm text-muted-foreground">You&apos;re offline. We&apos;ll check when you&apos;re back.</p> : null}
      {state.kind === "error" ? (
        googleCalloutNeedsReconnect(query.error) ? (
          <p className="text-sm text-destructive-on-tint">
            {googleCalloutErrorMessage(query.error, "Google Ads didn't answer. Try again in a moment.")}{" "}
            <Link href="/dashboard/integrations" className="font-medium underline underline-offset-4">
              Check connection
            </Link>
          </p>
        ) : (
          <ErrorState what="your Google callouts" reason={googleCalloutErrorMessage(query.error, "Google Ads didn't answer. Try again in a moment.")} onRetry={() => void query.refetch()} />
        )
      ) : null}
      {/* A failed re-read is said: data wins the state, so it would otherwise change nothing on screen. */}
      {query.isError && query.data ? (
        <p className="text-xs text-destructive-on-tint">
          {googleCalloutErrorMessage(query.error, "We couldn't check Google Ads again just now.")}{" "}
          <Button variant="link" className="h-auto p-0 text-xs" onClick={() => void query.refetch()} disabled={query.isFetching}>
            Try again
          </Button>
        </p>
      ) : null}
      {state.kind === "none" ? <p className="text-sm text-muted-foreground">This account has no callouts yet.</p> : null}
      {state.kind === "list" ? (
        <ul className="divide-y rounded-md border">
          {state.callouts.map((c) => (
            <li key={c.resourceName} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0 space-y-0.5">
                <p className="break-words text-sm font-medium">{c.text}</p>
                <p className={googleCalloutStatusIsProblem(c) ? "text-xs text-warning-on-tint" : "text-xs text-muted-foreground"}>{googleCalloutStatusLabel(c)}</p>
              </div>
              <div className="flex items-center gap-2">
                {googleCalloutAddedByGoogle(c) ? <Badge variant="secondary">Added by Google</Badge> : null}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pauseOnly || removingIds.has(c.assetId)}
                  onClick={() => {
                    setRemoving(c);
                    setConfirmOpen(true);
                  }}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {pauseOnly ? null : (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!canAdd) return;
            add.mutate({ key: queryKey, text: text.trim(), acceptWarning: false });
          }}
        >
          <Label htmlFor={`callout-${account.id}`}>New callout</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id={`callout-${account.id}`}
              className="w-72 max-w-full"
              value={text}
              placeholder="Free UK delivery"
              onChange={(e) => {
                setText(e.target.value);
                // Editing clears the warning, so typing the text back asks the check again.
                setWarning(null);
                setAddError(null);
              }}
              aria-describedby={`callout-${account.id}-hint`}
            />
            <Button type="submit" disabled={!canAdd}>
              {busy ? "Checking…" : "Check and add"}
            </Button>
          </div>
          <p id={`callout-${account.id}-hint`} className={length.over || length.multiline ? "text-xs text-destructive-on-tint" : "text-xs text-muted-foreground"}>
            {length.label}. {GOOGLE_CALLOUT_LENGTH_HINT}
          </p>
          {length.multiline ? <p className="text-xs text-destructive-on-tint">{GOOGLE_CALLOUT_ONE_LINE}</p> : null}
          <p className="text-xs text-muted-foreground">{GOOGLE_CALLOUT_CHECK_NOTE}</p>
          {addError ? <p className={addError.mayExist ? "text-sm text-warning-on-tint" : "text-sm text-destructive-on-tint"}>{addError.message}</p> : null}
          {warnedHere ? (
            <div className="space-y-2 rounded-md border border-warning/40 p-3">
              <p className="text-sm font-medium text-warning-on-tint">Our policy check warns about this callout</p>
              <p className="text-sm text-warning-on-tint">{warnedHere.message}</p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => add.mutate({ key: queryKey, text: warnedHere.text, acceptWarning: true })}>
                  Add anyway
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setWarning(null)}>
                  Change it
                </Button>
              </div>
            </div>
          ) : null}
        </form>
      )}

      <ConfirmAction
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={removeConfirmation?.title ?? "Remove this callout?"}
        what={removeConfirmation?.body ?? "The callout is removed from your Google Ads account."}
        where={`Google Ads account ${account.name}`}
        stops="You can add the same text again at any time."
        confirmLabel="Remove"
        cancelLabel="Keep it"
        destructive
        onConfirm={() => {
          if (removing) remove.mutate({ key: queryKey, callout: removing });
        }}
      />
    </RoleFence>
  );
}
