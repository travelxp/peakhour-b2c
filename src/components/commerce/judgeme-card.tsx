"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/hooks/use-locale";
import { useOrgRole } from "@/hooks/use-autonomy-page";
import { useConnectJudgeMe, useDisconnectJudgeMe, useJudgeMeState } from "@/hooks/use-judgeme";
import { mayAct, ROLE_REASON } from "@/lib/autonomy";
import { refusalSentence } from "@/lib/api/commerce-console";
import { JUDGEME_TOKEN_HELP, cleanToken, judgemeProblemSentence, judgemeStatusLine } from "@/lib/api/commerce-judgeme";

/**
 * The Judge.me card of the Reviews page: connect with the Private API token, the state of the read, and disconnect. Shown only for a Shopify store (the api says
 * `available`); a store whose reviews come from WooCommerce has nothing to connect. Owner or admin connects and disconnects, as the integrations page does.
 */
export function JudgeMeCard() {
  const state = useJudgeMeState();
  const role = useOrgRole();
  const { formatDateTime } = useLocale();
  const s = state.data;
  const connect = useConnectJudgeMe();
  const disconnect = useDisconnectJudgeMe();
  const [token, setToken] = useState("");
  const [confirming, setConfirming] = useState(false);
  if (state.isError) return <p role="alert" className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">Couldn&apos;t read the Judge.me connection. Nothing was changed.</p>;
  if (!s || !s.available) return null;

  const isAdmin = mayAct(role, "admin");
  const when = (iso: string | null) => (iso ? formatDateTime(iso) : null);
  // the api sends `pausedUntil` only while the pause lasts, and the state is read again when it ends (use-judgeme), so a finished pause is not shown
  const shownProblem = s.problem;
  const problem = judgemeProblemSentence(shownProblem, when(s.pausedUntil));
  const needsToken = !s.connected || s.problem === "token_rejected" || s.problem === "not_found";
  const clean = cleanToken(token);

  const submit = () => {
    if (!clean) return;
    connect.mutate(clean, {
      onSuccess: () => {
        setToken("");
        toast.success("Judge.me connected", { description: "Your reviews are read within the hour." });
      },
      onError: (e) => toast.error("Couldn't connect Judge.me", { description: refusalSentence(e, "Check the token and try again. Nothing was changed.") }),
    });
  };

  return (
    <section aria-label="Judge.me" className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Judge.me</h2>
        {s.connected && !shownProblem && <span className="text-sm text-muted-foreground">Connected</span>}
      </div>
      {problem && <p role="alert" className="rounded-lg bg-muted px-3 py-2 text-sm">{problem}</p>}
      {s.connected && !shownProblem && <p className="text-sm text-muted-foreground">{judgemeStatusLine(s, when(s.lastSyncAt))}</p>}
      {!s.connected && <p className="text-sm text-muted-foreground">Read your Shopify store&apos;s reviews from Judge.me here, draft replies, and post them to Judge.me without leaving Peakhour. {JUDGEME_TOKEN_HELP}</p>}
      {needsToken && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Input type="password" autoComplete="off" aria-label="Judge.me private API token" placeholder="Private API token" className="max-w-xs" value={token} disabled={!isAdmin || connect.isPending} onChange={(e) => setToken(e.target.value)} />
          <Button type="submit" size="sm" disabled={!isAdmin || !clean || connect.isPending} title={isAdmin ? undefined : ROLE_REASON.admin}>{connect.isPending ? "Checking…" : s.connected ? "Reconnect" : "Connect Judge.me"}</Button>
          {!isAdmin && <span className="text-micro text-muted-foreground">{ROLE_REASON.admin}</span>}
        </form>
      )}
      {s.connected && (
        <div className="flex flex-wrap items-center gap-2">
          {confirming ? (
            <>
              <span className="text-sm text-muted-foreground">Peakhour will delete the token and stop reading. Reviews already read stay.</span>
              <Button
                size="sm"
                variant="outline"
                disabled={disconnect.isPending}
                onClick={() =>
                  disconnect.mutate(undefined, {
                    onSuccess: () => {
                      setConfirming(false);
                      toast.success("Judge.me disconnected", { description: "The token was deleted." });
                    },
                    onError: (e) => toast.error("Couldn't disconnect Judge.me", { description: refusalSentence(e, "Nothing was changed.") }),
                  })
                }
              >
                {disconnect.isPending ? "Disconnecting…" : "Yes, disconnect"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Keep it</Button>
            </>
          ) : (
            <Button size="sm" variant="outline" disabled={!isAdmin} title={isAdmin ? undefined : ROLE_REASON.admin} onClick={() => setConfirming(true)}>Disconnect</Button>
          )}
        </div>
      )}
    </section>
  );
}
