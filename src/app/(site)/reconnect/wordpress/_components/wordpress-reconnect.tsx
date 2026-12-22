"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Plug } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { Input } from "@/components/ui/input";
import { FlowButton, FlowCard, FlowHead, FlowNotice, FlowPage, FlowSpinner } from "@/components/marketing/flow/flow-kit";
import { approveWordpressReconnect } from "@/lib/api/wordpress-reconnect";
import { HOME_ROUTE } from "@/lib/nav-home";
import { errCopy } from "./reconnect-copy";

type Phase = "idle" | "approving" | "done" | "error";

export function WordpressReconnect() {
  const params = useSearchParams();
  const site = params.get("site") ?? "";
  const { isAuthenticated, isLoading } = useAuth();

  const [code, setCode] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [errCode, setErrCode] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [host, setHost] = useState("");

  async function handleApprove() {
    const trimmed = code.trim();
    if (!trimmed || !site) return;
    setPhase("approving");
    try {
      const r = await approveWordpressReconnect(site, trimmed);
      setHost(r.host || "");
      setPhase("done");
    } catch (e: unknown) {
      setErrCode((e as { code?: string })?.code ?? "");
      setErrMsg((e as { message?: string })?.message ?? "The site didn't reconnect. Try again.");
      setPhase("error");
    }
  }

  const showLoading = isLoading;
  const showMissing = !isLoading && !site;
  const showSignIn = !isLoading && !!site && !isAuthenticated;
  const ready = !isLoading && !!site && isAuthenticated;

  return (
    <FlowPage>
      <FlowCard>
        <FlowHead icon={Plug} title="Reconnect your WordPress site">
          Enter the code shown in your WordPress plugin to link this site back to your account.
        </FlowHead>
        <div className="mt-5 space-y-4">
          {showLoading && (
            <div role="status" className="flex items-center gap-2.5 text-sm text-muted-foreground">
              <FlowSpinner />
              Loading…
            </div>
          )}

          {showMissing && (
            <FlowNotice tone="bad" role="alert">
              <p className="font-bold">This link is incomplete</p>
              <p className="mt-1">
                Open Peakhour in your WordPress admin and select Reconnect.
              </p>
            </FlowNotice>
          )}

          {showSignIn && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Sign in to your Peakhour account. Then open the Reconnect link from your WordPress
                admin again.
              </p>
              <FlowButton asChild>
                <Link href="/auth">Sign in</Link>
              </FlowButton>
            </div>
          )}

          {ready && (phase === "idle" || phase === "approving" || phase === "error") && (
            <div className="space-y-4">
              {phase === "error" && (() => {
                const ec = errCopy(errCode, errMsg);
                return (
                  <FlowNotice tone="bad" role="alert">
                    <p className="font-bold">{ec.title}</p>
                    <p className="mt-1">{ec.body}</p>
                  </FlowNotice>
                );
              })()}
              <div className="space-y-2">
                <label htmlFor="reconnect-code" className="text-sm font-bold">
                  Pairing code
                </label>
                <Input
                  id="reconnect-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="e.g. AB3K77"
                  autoComplete="off"
                  autoCapitalize="characters"
                  maxLength={16}
                  className="h-12 rounded-xl bg-card text-base uppercase tracking-widest"
                  disabled={phase === "approving"}
                />
              </div>
              <FlowButton onClick={handleApprove} disabled={!code.trim() || phase === "approving"}>
                {phase === "approving" ? (
                  <span className="flex items-center gap-2">
                    <FlowSpinner onBrand className="size-4" />
                    Reconnecting…
                  </span>
                ) : (
                  "Reconnect this site"
                )}
              </FlowButton>
            </div>
          )}

          {ready && phase === "done" && (
            <div className="space-y-3">
              <FlowNotice tone="ok" role="status">
                <p className="font-bold">Site reconnected</p>
                <p className="mt-1">
                  {`${host || "Your site"} is linked again. You can close this tab — WordPress will pick it up automatically.`}
                </p>
              </FlowNotice>
              <FlowButton asChild>
                <Link href={HOME_ROUTE}>Go to dashboard</Link>
              </FlowButton>
            </div>
          )}
        </div>
      </FlowCard>
    </FlowPage>
  );
}
