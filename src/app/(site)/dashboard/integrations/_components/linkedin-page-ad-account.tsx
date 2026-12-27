"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { api, ApiError } from "@/lib/api";
import { linkedInAdsApi } from "@/lib/api/linkedin-ads";
import { LINKEDIN_PAGE_SCOPED_QUERY_KEYS } from "@/lib/linkedin-cache";
import { linkedinAdAccountBareId, linkedinAdAccountIdLine, linkedinAdAccountLabel } from "@/lib/linkedin-ad-accounts";
import { Button } from "@/components/ui/button";
import { RoleFence } from "@/components/role-fence";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** The Select value that means "this Page has no default of its own": it is sent to the api as null. */
const BUSINESS_DEFAULT = "__business_default__";

const sameAccount = (a: string, b: string) => linkedinAdAccountBareId(a) === linkedinAdAccountBareId(b);

/**
 * Which ad account this LinkedIn Page spends from, in Connected accounts under "Ad accounts Peakhour may use".
 *
 * ★WHY IT STILL EXISTS. LinkedIn publishes no link between a Page and an ad account, and the api still needs the answer
 * (`connectionAdAccountId`): an older connection with two or more enabled accounts and no choice refuses boosts and lead-form
 * publishing with "no ad account". Offers only the business's ENABLED accounts (the set the PUT validates against), with
 * "Use the business default" to clear the Page's own. With one enabled account there is nothing to choose, so a plain line.
 * A Page-less (personal feed) connection has no Page to map, and shows nothing.
 */
export function LinkedInPageAdAccount() {
  const queryClient = useQueryClient();
  const state = useQuery({
    queryKey: ["linkedin-page-ad-account"],
    queryFn: () => linkedInAdsApi.pageAdAccount(),
    retry: (failureCount, err) => {
      // Not connected is an answer, not a transient failure.
      if (err instanceof ApiError && (err.status === 400 || err.status === 403)) return false;
      return failureCount < 2;
    },
    staleTime: 60_000,
  });

  // The Page's own name, from the connected LinkedIn Pages (the same list Content uses); "this Page" until it is known.
  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    queryFn: () => api.get<{ integrations: Array<{ provider: string; account?: { extra?: { pages?: Array<{ organizationId: string; organizationName?: string }> } } }> }>("/v1/integrations"),
    staleTime: 30_000,
    retry: false,
  });
  const activeId = state.data?.activePageId;
  const pageName =
    (integrations.data?.integrations ?? []).filter((i) => i.provider === "linkedin_content").flatMap((i) => i.account?.extra?.pages ?? []).find((p) => String(p.organizationId) === String(activeId))?.organizationName?.trim() || "this Page";

  const save = useMutation({
    mutationFn: ({ pageId, adAccountId }: { pageId: string; adAccountId: string | null }) =>
      linkedInAdsApi.setPageAdAccount(pageId, adAccountId),
    onSuccess: () => {
      // Removed, not invalidated: a mounted list would keep rendering the previous account's campaigns through a refetch.
      for (const queryKey of LINKEDIN_PAGE_SCOPED_QUERY_KEYS) queryClient.removeQueries({ queryKey });
      toast.success(`Default ad account saved for ${pageName}.`);
    },
    onError: (err) => {
      if (err instanceof ApiError && (err.code === "AD_ACCOUNT_NOT_CHOSEN" || err.code === "AD_ACCOUNT_NOT_IN_BUSINESS")) {
        // An account unticked since this loaded: reload to show what is enabled now.
        void queryClient.invalidateQueries({ queryKey: ["linkedin-page-ad-account"] });
        toast.error(err.message);
        return;
      }
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        toast.error(err.message);
        return;
      }
      toast.error("Couldn't save the ad account. Try again in a moment.");
    },
  });

  // A 4xx is an answer (not connected); a 5xx or a failed request (offline, timeout: not an ApiError) is a read that failed, and says so.
  if (state.isError && !(state.error instanceof ApiError && state.error.status < 500)) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs" role="alert">
        <span>Couldn&apos;t load this Page&apos;s ad account.</span>
        <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => void state.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  // An api that does not scope by Page yet: a picker whose writes nothing reads would let someone "fix" this and see no change.
  if (state.isLoading || !state.data || state.data.activePageId === undefined || !state.data.activePageId) return null;

  const { activePageId, adAccountId, accounts, byPage, businessDefaultId } = state.data;
  if (accounts.length === 0) return null;

  if (accounts.length === 1) {
    const only = accounts[0]!;
    return (
      <p className="text-xs text-muted-foreground">
        {pageName === "this Page" ? "This Page" : pageName}&apos;s ad account: {linkedinAdAccountLabel(only)}{" "}
        <span>{linkedinAdAccountIdLine({ id: only.id, currency: only.currency ?? undefined })}</span>
      </p>
    );
  }

  const label = linkedinAdAccountLabel;
  const ownId = byPage?.[activePageId];
  const own = ownId ? accounts.find((a) => sameAccount(a.id, ownId)) : undefined;
  const businessDefault = businessDefaultId ? accounts.find((a) => sameAccount(a.id, businessDefaultId)) : undefined;
  const current = accounts.find((a) => adAccountId !== null && sameAccount(a.id, adAccountId));

  return (
    <RoleFence needs="edit" what="change the ad account for a Page" className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium">Ad account for {pageName}</p>
          <p className="text-micro text-muted-foreground">
            {adAccountId
              ? own
                ? `Boosts and Lead Gen Forms for ${pageName} use this account.`
                : `Uses the business default${current ? `: ${label(current)}` : ""}. Boosts and Lead Gen Forms for ${pageName} use it.`
              : `Choose which account ${pageName} spends from. Boosts and Lead Gen Forms wait for it.`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {save.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {/* Fully controlled, including while unmapped, so a refused write reverts the control by itself. */}
          <Select
            value={
              save.isPending && save.variables
                ? (save.variables.adAccountId ?? BUSINESS_DEFAULT)
                : (own?.id ?? (businessDefault ? BUSINESS_DEFAULT : undefined))
            }
            disabled={save.isPending}
            onValueChange={(next) => save.mutate({ pageId: activePageId, adAccountId: next === BUSINESS_DEFAULT ? null : next })}
          >
            <SelectTrigger aria-label={`Ad account for ${pageName}`} className="w-60">
              <SelectValue placeholder="Choose an ad account" />
            </SelectTrigger>
            <SelectContent>
              {businessDefault ? (
                <SelectItem value={BUSINESS_DEFAULT}>
                  Use the business default
                  <span className="ml-1.5 text-xs text-muted-foreground">{label(businessDefault)}</span>
                </SelectItem>
              ) : null}
              {accounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {label(a)}
                  <span className="ml-1.5 text-xs text-muted-foreground">
                    {linkedinAdAccountIdLine({ id: a.id, currency: a.currency ?? undefined })}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <span className="sr-only" aria-live="polite">
        {save.isPending ? "Saving ad account" : ""}
      </span>
    </RoleFence>
  );
}
