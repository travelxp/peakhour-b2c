"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { formatProviderName } from "@/lib/provider-names";
import { stripReturnParams } from "@/lib/strip-return-params";
import { metaConnectNoticeMessage } from "@/lib/meta-connect-notice";
import { connectedToastMessage } from "@/lib/connect-target";
import { useOptionalAuth } from "@/providers/auth-provider";

/** How long the success toast waits for /me to name the business. */
const ME_WAIT_MS = 3000;

/**
 * Post-OAuth confirmation for any surface the connect flow can return to.
 *
 * The api's callback used to send EVERY provider to /dashboard/settings,
 * which is why reconnecting LinkedIn Ads to fix a boost ended on a
 * settings page with a green banner and no way back to the post the user
 * was boosting. `/v1/integrations/:provider/authorize?returnTo=` now
 * brings them back here instead — and the surface they land on has to say
 * the connect worked, which is this component's whole job.
 *
 * Mount it on any page passed as a `returnTo` target. It:
 *   1. toasts success (a toast, not a banner: the returning surface is
 *      the user's real destination and must not be pushed down by a
 *      dismissible strip),
 *   2. invalidates the connection-state queries so the page it returns to
 *      doesn't keep rendering its pre-connect "Connect" CTA — the stale
 *      state that invites a needless reconnect, which revokes the token
 *      we just minted (the LinkedIn reconnect loop),
 *   3. strips the params so a refresh (or a back-navigation) doesn't
 *      re-announce a connect that happened minutes ago.
 *
 * ERRORS ARE NOT HANDLED HERE. The api deliberately keeps
 * `?integration=error` on /dashboard/settings, the only surface that
 * renders the full failure copy (including the brand-mismatch "request a
 * review" affordance). If that ever changes, this is where the error
 * branch belongs.
 */
export function OAuthConnectResult() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  // The toast names the business the connect landed in (CX-1). It waits for /me,
  // so a cold load announces once the name is known, not before.
  const auth = useOptionalAuth();
  // ...but not forever: a /me that errors or is slow must not swallow the
  // toast, the invalidation and the param strip. After ~3s it says the plain line.
  const [waitedOut, setWaitedOut] = useState(false);
  const connected = searchParams?.get("integration") === "connected";
  const authLoading = auth ? auth.isLoading : false;
  useEffect(() => {
    if (!connected || !authLoading) return;
    const t = setTimeout(() => setWaitedOut(true), ME_WAIT_MS);
    return () => clearTimeout(t);
  }, [connected, authLoading]);
  const authReady = !authLoading || waitedOut;
  const businessName = authLoading ? null : (auth?.business?.name ?? null);
  // A ref, not state: React 18 double-invokes effects in dev, and the
  // router.replace below is async — without this the toast fires twice.
  const announced = useRef(false);

  useEffect(() => {
    if (announced.current) return;
    if (searchParams?.get("integration") !== "connected") return;
    if (!authReady) return;
    announced.current = true;

    const provider = searchParams.get("provider") ?? "";
    // A Meta connect that stored no Page, or no Instagram-linked Page, says
    // what is still missing instead of a bare success (lib/meta-connect-notice).
    // Held on screen: it asks the merchant to do something.
    const notice = metaConnectNoticeMessage(searchParams.get("meta_notice"));
    if (notice) toast.warning(notice, { duration: 20_000 });
    else toast.success(connectedToastMessage(formatProviderName(provider), businessName));

    // Same keys the settings page invalidates on connect.
    queryClient.invalidateQueries({ queryKey: ["content-hub-integrations"] });
    queryClient.invalidateQueries({ queryKey: ["linkedin-me"] });
    // D-03b: the outcomes page's reconnect card is the api's, in /outcomes.
    queryClient.invalidateQueries({ queryKey: ["growth-outcomes"] });

    // Drop only OUR params — a returnTo carrying its own query (e.g.
    // /dashboard/ads?channel=linkedin) must keep it, or the page reloads
    // onto a different channel than the user left.
    const qs = stripReturnParams(searchParams, ["integration", "provider", "meta_notice"]);
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [searchParams, pathname, router, queryClient, authReady, businessName]);

  return null;
}
