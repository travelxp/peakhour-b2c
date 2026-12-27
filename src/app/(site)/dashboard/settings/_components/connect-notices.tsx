"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { integrationsAckHref, isAckRequiredCode } from "@/lib/overseas-ack";
// Shared with every other surface the OAuth callback can return to (?returnTo=), so a new provider is labelled once, not per page.
import { formatProviderName } from "@/lib/provider-names";
import { metaConnectNoticeMessage } from "@/lib/meta-connect-notice";
import { RequestReviewButton } from "@/components/integrations/request-review-button";
import { CreateWorkspaceButton } from "@/components/integrations/create-workspace-button";

/**
 * What an OAuth callback (`?integration=connected|error`) says when it returns to Settings: a connect that worked, a Meta connect that stored no Page, a LinkedIn
 * account with several Company Pages, or why a connect was refused. It sat in the General page before the page became the T5 form; it is the same code, moved here whole.
 */
export function ConnectNotices() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [justConnectedProvider, setJustConnectedProvider] = useState<string | null>(null);
  // Set beside `justConnectedProvider` from the callback's `?meta_notice=`.
  const [metaNotice, setMetaNotice] = useState<string | null>(null);
  // Set when the OAuth callback flags a multi-page LinkedIn connect (`select_page=1`): the connected member admins several Company Pages, and the auto-seeded default needs human confirmation.
  const [selectPagePrompt, setSelectPagePrompt] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  // Raw context for a brand_mismatch block, so the user can dispute it ("request a review"). Null unless the last connect was blocked as a wrong brand.
  const [mismatchContext, setMismatchContext] = useState<{
    provider: string;
    anchor: string | null;
    candidate: string | null;
  } | null>(null);


  useEffect(() => {
    if (searchParams?.get("integration") === "connected") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the OAuth return params once on arrival
      setJustConnectedProvider(searchParams.get("provider") ?? "");
      setMetaNotice(metaConnectNoticeMessage(searchParams.get("meta_notice")));
      setSelectPagePrompt(searchParams.get("select_page") === "1");
      // Refetch integration status everywhere immediately after a successful
      // OAuth. Otherwise the content/composer pages keep their cached
      // pre-connect state and show a stale "Connect" CTA — which invites a
      // needless reconnect that revokes the token we just issued (the
      // LinkedIn reconnect loop). These keys cover the content-hub gate and
      // the LinkedIn identity/me read.
      queryClient.invalidateQueries({ queryKey: ["content-hub-integrations"] });
      queryClient.invalidateQueries({ queryKey: ["linkedin-me"] });
      // D-03b: the outcomes page's reconnect card is the api's, in /outcomes
      //  — left stale, it invites the same needless reconnect.
      queryClient.invalidateQueries({ queryKey: ["growth-outcomes"] });
    } else if (searchParams?.get("integration") === "error") {
      const provider = searchParams.get("provider");
      const msg = searchParams.get("msg");
      const anchor = searchParams.get("anchor");
      // Missing overseas acknowledgement: the dialog lives on the Integrations
      // page, so send the merchant there instead of showing a generic error.
      if (isAckRequiredCode(msg)) {
        router.replace(integrationsAckHref(searchParams));
        return;
      }
      setConnectError(oauthErrorMessage(provider, msg, anchor));
      // Only a brand-mismatch block is disputable via "request a review".
      if (msg === "brand_mismatch" && provider) {
        setMismatchContext({ provider, anchor, candidate: searchParams.get("candidate") });
      } else {
        setMismatchContext(null);
      }
    }
  }, [searchParams, queryClient, router]);

  return (
    <>
      {justConnectedProvider !== null && metaNotice === null && (
        <div className="flex items-center gap-2 rounded-lg bg-success/10 border border-success/20 p-4 text-sm text-success-on-tint">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {formatProviderName(justConnectedProvider)} connected successfully!
        </div>
      )}

      {/* A Meta connect that stored no Page, or no Instagram-linked Page: the
          next step, not a success (lib/meta-connect-notice). */}
      {justConnectedProvider !== null && metaNotice !== null && (
        <div role="status" className="flex items-start gap-2 rounded-lg bg-warning/10 border border-warning/30 p-4 text-sm text-warning-on-tint">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{metaNotice}</span>
        </div>
      )}

      {selectPagePrompt && (
        <div className="flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm text-warning-on-tint">
          <p className="font-medium">Which Company Page belongs to this business?</p>
          <p>
            Your LinkedIn account manages several Company Pages. Posts publish
            as the page mapped to this business, so please confirm which page
            that should be.
          </p>
          <Link
            href="/dashboard/integrations?manage_pages=1"
            className="w-fit font-medium underline underline-offset-2 hover:no-underline"
          >
            Choose your Company Page
          </Link>
        </div>
      )}

      {connectError !== null && (
        <div className="flex flex-col gap-2 rounded-lg bg-destructive/10 border border-destructive/20 p-4 text-sm text-destructive">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {connectError}
          </div>
          {mismatchContext && (
            <div className="flex flex-wrap gap-2 pl-6">
              <CreateWorkspaceButton
                provider={mismatchContext.provider}
                suggestedName={mismatchContext.candidate}
              />
              <RequestReviewButton
                provider={mismatchContext.provider}
                anchor={mismatchContext.anchor}
                candidate={
                  mismatchContext.candidate
                    ? { displayName: mismatchContext.candidate }
                    : undefined
                }
                variant="outline"
                className="gap-1.5"
              />
            </div>
          )}
        </div>
      )}
    </>
  );
}

// Friendly copy for the OAuth callback's ?integration=error&msg=<code>.
// Codes are emitted by peakhour-api integrations/routes.ts. Unknown codes
// fall through to a generic message so a new backend code never renders raw.
function oauthErrorMessage(provider: string | null, msg: string | null, anchor?: string | null): string {
  const name = formatProviderName(provider ?? "");
  switch (msg) {
    case "brand_mismatch":
      // The integration-fit guard blocked a different-brand account from
      // attaching to this workspace (one workspace = one business).
      return `That ${name} account looks like a different brand${anchor ? ` from ${anchor}` : ""}. To keep your content on-message, each workspace is one business — connect it to its own workspace instead.`;
    case "store_already_connected":
      return `That Shopify store is already connected to another business. Each store can be linked to one business at a time.`;
    case "invalid_shop":
      return `That doesn't look like a valid Shopify store domain. Use your permanent your-store.myshopify.com address.`;
    case "shop_mismatch":
      return `The store that approved the connection didn't match the one you entered. Please try connecting ${name} again.`;
    case "hmac_invalid":
    case "state_mismatch":
    case "state_expired":
    case "invalid_state":
      return `We couldn't verify that ${name} connection securely. Please try again.`;
    case "misconfigured":
      return `${name} isn't fully configured yet. Please contact support.`;
    default:
      return `We couldn't finish connecting ${name}. Please try again.`;
  }
}
