"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Globe } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { FlowButton, FlowCard, FlowHead, FlowNotice, FlowPage, FlowSpinner, flowFacts, flowOption } from "@/components/marketing/flow/flow-kit";
import {
  fetchClaimCandidates,
  claimWordpressSite,
  type ClaimCandidates,
} from "@/lib/api/wordpress-claim";
import { ACCOUNT_REFUSALS, NEEDS_CONFIRMATION, STORE_FIRST, SEPARATE_TRIAL_NOTE, STORE_FIRST_WORDS, TRY_AGAIN, anchorOf, canConnect, confirmQuestion, errCopy, retryCanFix, type ClaimCopy } from "./claim-copy";
import { ClaimBody } from "./claim-body";
import { BusinessChooser } from "./business-chooser";

/** Result of the post-auth flow (fetch candidates → choose → claim). The
 *  pre-auth phases (loading auth / missing link / need sign-in) are DERIVED at
 *  render time from props, so the effect never sets state synchronously. */
type FetchState = "loading" | "choose" | "claiming" | "storeFirst" | "done" | "error";

export function WordpressClaim() {
  const params = useSearchParams();
  const site = params.get("site") ?? "";
  const token = params.get("t") ?? "";
  const { isAuthenticated, isLoading, switchOrg, switchBusiness, logout } = useAuth();

  const [fetchState, setFetchState] = useState<FetchState>("loading");
  const [data, setData] = useState<ClaimCandidates | null>(null);
  const [selectedOrg, setSelectedOrg] = useState<string>("");
  const [errCode, setErrCode] = useState<string>("");
  const [errMsg, setErrMsg] = useState<string>("");
  const [claimedName, setClaimedName] = useState<string>("");
  const [errAnchor, setErrAnchor] = useState<string | undefined>(undefined);
  // The api's 409 INTEGRATION_NEEDS_CONFIRMATION for the account picked.
  const [confirmPrompt, setConfirmPrompt] = useState<string | null>(null);
  const [errStatus, setErrStatus] = useState<number | undefined>(undefined);
  // ★EVERY account that has refused this site, by orgId: it stays blocked with
  //  its reason, and when none is left to try the page says so and stops.
  const [refusals, setRefusals] = useState<Record<string, ClaimCopy>>({});

  // Bumped to read the choices again: after a failed read, or when the api says they have changed.
  const [readAgain, setReadAgain] = useState(0);
  // Which read is on screen: the chooser is built afresh for each, so it lists and picks from that answer.
  const [readNo, setReadNo] = useState(0);
  const [gone, setGone] = useState("");
  // Set by the return from buying a business, on this same page: the choices are read again.
  const into = params.get("into") ?? "";

  const ready = !isLoading && isAuthenticated && !!site && !!token;

  useEffect(() => {
    // Only the async candidate fetch lives here; all setState is in the
    // resolved/ rejected callbacks (never synchronous in the effect body).
    if (!ready) return;
    let cancelled = false;
    fetchClaimCandidates(site, token)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setReadNo((n) => n + 1);
        if (d.orgs.length === 1) setSelectedOrg(d.orgs[0]!.orgId);
        setFetchState("choose");
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setErrCode((e as { code?: string })?.code ?? "");
        setErrMsg((e as { message?: string })?.message ?? "Something went wrong.");
        setErrStatus((e as { status?: number })?.status);
        setFetchState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [ready, site, token, readAgain, into]);

  function reread() {
    setFetchState("loading");
    setReadAgain((n) => n + 1);
  }

  function fail(code: string, message: string, status?: number) {
    setErrCode(code);
    setErrMsg(message);
    setErrAnchor(undefined);
    setErrStatus(status);
    setFetchState("error");
  }

  async function handleClaim(confirmed = false) {
    if (!selectedOrg || !data) return;
    const orgName = data.orgs.find((o) => o.orgId === selectedOrg)?.name ?? "your account";
    setFetchState("claiming");
    setConfirmPrompt(null);
    try {
      await claimWordpressSite(site, token, selectedOrg, confirmed);
      setClaimedName(orgName);
      setFetchState("done");
    } catch (e: unknown) {
      const code = (e as { code?: string })?.code ?? "";
      const message = (e as { message?: string })?.message ?? "The site didn't connect.";
      const anchor = anchorOf((e as { details?: unknown })?.details);
      const status = (e as { status?: number })?.status;
      const hasOtherAccounts = data.orgs.some(
        (o) => o.orgId !== selectedOrg && canConnect(o.role) && !refusals[o.orgId],
      );
      if (code === NEEDS_CONFIRMATION && !confirmed) {
        // Nothing moved. Back to the choice, with the question asked.
        setConfirmPrompt(confirmQuestion({ host: data.site.host, orgName, anchor }));
        setFetchState("choose");
        return;
      }
      if (ACCOUNT_REFUSALS.includes(code) && hasOtherAccounts) {
        const refusal = errCopy(code, message, { host: data.site.host, orgName, anchor, hasOtherAccounts });
        setRefusals((r) => ({ ...r, [selectedOrg]: refusal }));
        setFetchState("choose");
        return;
      }
      setErrCode(code);
      setErrMsg(message);
      setErrAnchor(anchor);
      setErrStatus(status);
      setFetchState("error");
    }
  }

  // A person with no account: the site's own becomes their first, as the
  // Shopify page does with a store's (owner, 2026-12-26).
  async function handleAdopt(separate = false) {
    setFetchState("claiming");
    try {
      // `separate`: they read that a Shopify store may be theirs and want an account of its own all the same.
      const res = await claimWordpressSite(site, token, undefined, separate);
      // Best-effort: the claim has committed, so a failed switch is not an error.
      try {
        await switchOrg(res.orgId);
        if (res.businessId) await switchBusiness(res.businessId);
      } catch {
        /* the switchers pick it up */
      }
      setClaimedName("your account");
      setFetchState("done");
    } catch (e: unknown) {
      if ((e as { code?: string })?.code === STORE_FIRST) {
        setFetchState("storeFirst");
        return;
      }
      setErrCode((e as { code?: string })?.code ?? "");
      setErrMsg((e as { message?: string })?.message ?? "The site didn't connect.");
      setErrStatus((e as { status?: number })?.status);
      setFetchState("error");
    }
  }

  // Signed out first, or the sign-in page would send them straight back as the same person.
  async function handleOtherEmail() {
    // ★Sign-out goes there itself, in one step: a second push would leave a bare /auth between, and Back would lose this claim link.
    await logout(signInHref);
  }

  // Sign-in returns straight to this claim link (owner yes 2026-12-26), as the
  // Shopify page does. auth-flow passes this link to the sign-in request, and the api
  // admits a new email for it once the site has proven it runs the plugin.
  const signInHref = `/auth?next=${encodeURIComponent(
    `/claim/wordpress?site=${encodeURIComponent(site)}&t=${encodeURIComponent(token)}`,
  )}`;

  // Derived phase: pre-auth states from props, then the async fetchState.
  const showLoading = isLoading || (ready && fetchState === "loading");
  const showMissing = !isLoading && (!site || !token);
  const showSignIn = !isLoading && !!site && !!token && !isAuthenticated;

  // An api that lists businesses: the approved "Which business is this site for?" screen. An older one: as before.
  // So is a person with no account at all, who has no business to choose.
  if (ready && fetchState === "choose" && data?.businesses && data.orgs.length > 0) {
    return (
      <BusinessChooser
        key={readNo}
        site={site}
        token={token}
        data={data}
        intoBusinessId={into}
        gone={gone}
        onDone={(name) => {
          setClaimedName(name);
          setFetchState("done");
        }}
        onDeadLink={fail}
        onStale={(message) => {
          setGone(message);
          reread();
        }}
      />
    );
  }

  return (
    <FlowPage>
      <FlowCard>
        <FlowHead icon={Globe} title="Connect your WordPress site">
          {ready && fetchState === "choose" && data?.site?.host ? data.site.host : null}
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
                Open Peakhour in your WordPress admin and select “Claim”.
              </p>
            </FlowNotice>
          )}

          {showSignIn && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Sign in to connect this WordPress site to your Peakhour account. You&apos;ll come
                straight back here to finish.
              </p>
              <FlowButton asChild>
                <Link href={signInHref}>Sign in</Link>
              </FlowButton>
            </div>
          )}

          {ready && fetchState === "choose" && data && (
            <div className="space-y-4">
              {data.orgs.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  Pick the Peakhour account for this site.
                </p>
              )}
              <div className={flowFacts}>
                <div>
                  Signed in as{" "}
                  <span className="font-medium text-foreground">{data.signedInEmail ?? "your account"}</span>
                </div>
                {data.site.adminEmail && (
                  <div>
                    WordPress admin:{" "}
                    <span className="font-medium text-foreground">{data.site.adminEmail}</span>
                  </div>
                )}
              </div>

              {data.orgs.length === 0 ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Create your Peakhour account from{" "}
                    <span className="font-medium text-foreground">{data.site.host}</span>.
                  </p>
                  <FlowButton onClick={() => void handleAdopt()}>Create my account with this site</FlowButton>
                </div>
              ) : data.orgs.length === 1 ? (
                <p className="text-sm">
                  Connect to <span className="font-medium">{data.orgs[0]!.name}</span>.
                </p>
              ) : (
                <ul className="space-y-2">
                  {data.orgs.map((o) => {
                    const selected = o.orgId === selectedOrg;
                    return (
                      <li key={o.orgId}>
                        <button
                          type="button"
                          onClick={() => {
                            // Another account: its own answer.
                            setSelectedOrg(o.orgId);
                            setConfirmPrompt(null);
                          }}
                          aria-pressed={selected}
                          className={flowOption(selected, false, true)}
                        >
                          <span className="font-medium">{o.name}</span>
                          <span className="text-sm text-muted-foreground">{o.role}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {refusals[selectedOrg] && (
                <FlowNotice tone="bad" role="alert">
                  <p className="font-bold">{refusals[selectedOrg]!.title}</p>
                  <ClaimBody copy={refusals[selectedOrg]!} />
                </FlowNotice>
              )}

              {confirmPrompt ? (
                <FlowNotice tone="warn" role="alert">
                  <p>{confirmPrompt}</p>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <FlowButton onClick={() => void handleClaim(true)} className="sm:flex-1">
                      It&apos;s the same business, connect it
                    </FlowButton>
                    <FlowButton asChild variant="ghost" className="sm:flex-1">
                      <Link href="/dashboard">Go to dashboard</Link>
                    </FlowButton>
                  </div>
                </FlowNotice>
              ) : data.orgs.length === 0 ? null : (
                <FlowButton onClick={() => void handleClaim()} disabled={!selectedOrg || !!refusals[selectedOrg]}>
                  Connect this site
                </FlowButton>
              )}

              {refusals[selectedOrg] && (
                <FlowButton asChild variant="ghost">
                  <Link href="/dashboard">Go to dashboard</Link>
                </FlowButton>
              )}
            </div>
          )}

          {ready && fetchState === "claiming" && (
            <div role="status" className="flex items-center gap-2.5 text-sm text-muted-foreground">
              <FlowSpinner />
              Connecting…
            </div>
          )}

          {ready && fetchState === "storeFirst" && (
            <div className="space-y-3">
              <FlowNotice tone="warn" role="alert">
                <p>{STORE_FIRST_WORDS}</p>
              </FlowNotice>
              <FlowButton onClick={() => void handleOtherEmail()}>Sign in with another email</FlowButton>
              <FlowButton variant="ghost" onClick={() => void handleAdopt(true)}>
                Create a separate account
              </FlowButton>
              <p className="text-sm text-muted-foreground">{SEPARATE_TRIAL_NOTE}</p>
            </div>
          )}

          {ready && fetchState === "done" && (
            <div className="space-y-3">
              <FlowNotice tone="ok" role="status">
                <p className="font-bold">Site connected</p>
                {claimedName ? (
                  <p className="mt-1">
                    {data?.site?.host ?? "Your site"} is now linked to <span className="font-bold">{claimedName}</span>.
                  </p>
                ) : null}
              </FlowNotice>
              <FlowButton asChild>
                <Link href="/dashboard">Go to dashboard</Link>
              </FlowButton>
            </div>
          )}

          {ready && fetchState === "error" && (() => {
            const ec = errCopy(errCode, errMsg, {
              host: data?.site.host ?? "",
              orgName: data?.orgs.find((o) => o.orgId === selectedOrg)?.name ?? "",
              anchor: errAnchor,
              hasOtherAccounts: false,
              status: errStatus,
            });
            return (
              <div className="space-y-3">
                <FlowNotice tone="bad" role="alert">
                  <p className="font-bold">{ec.title}</p>
                  <ClaimBody copy={ec} />
                </FlowNotice>
                {/* The choices could not be read (nothing was sent), or the refusal passes: read again and press again. */}
                {((!data && retryCanFix(errCode, errStatus)) || TRY_AGAIN.includes(errCode)) && <FlowButton onClick={reread}>Try again</FlowButton>}
                <FlowButton asChild variant="ghost">
                  <Link href="/dashboard">Go to dashboard</Link>
                </FlowButton>
              </div>
            );
          })()}
        </div>
      </FlowCard>
    </FlowPage>
  );
}
