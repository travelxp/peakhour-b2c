"use client";

/**
 * "Add your WordPress site" (L-5, the approved Console drawing): address, then waiting for the site, then connected. Linking itself happens where it
 * always did: Connect in the plugin, then the claim page. This page only starts that, and asks the api whether this business is connected at exactly the address typed.
 */
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { integrationsListQuery } from "@/lib/nav-queries";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { localStore, pluginInstallUrl, rememberAddSite, siteKey } from "@/lib/wordpress-add-site";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** How often the waiting page asks (only while the tab is visible). */
const WAIT_READ_MS = 5_000;

/** Each names only what is on the screen with it. A server error's own words are not for this screen. */
const CHECK_FAILED = "The address could not be checked. Select Continue to try again.";
const SITE_NOT_ASKED = "The address could not be checked. Edit the address, or select Continue anyway.";

type Step = { at: "address" } | { at: "bad"; address: string; unchecked: boolean } | { at: "wait"; address: string };

export function AddWordPressSite({ userId, orgId, businessId, businessName }: { userId: string; orgId: string; businessId: string; businessName: string }) {
  const [step, setStep] = useState<Step>({ at: "address" });
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const roleNote = useRoleNote("manage", "add a website");

  const queryClient = useQueryClient();

  // ★Asked of the api, by the full address: the connections list names a site by its host, and one host can hold several sites.
  const address = step.at === "wait" ? step.address : "";
  const link = useQuery({
    queryKey: ["wordpress-connected", orgId, businessId, address],
    queryFn: async () => {
      const answer = await api.post<{ linked: boolean }>("/v1/integrations/wordpress/connected", { address });
      // Connected accounts is behind this page: it must not show what it read before.
      if (answer.linked) void queryClient.invalidateQueries({ queryKey: integrationsListQuery(orgId, businessId).queryKey });
      return answer;
    },
    enabled: !!address,
    staleTime: 0,
    refetchInterval: (q) => (q.state.data?.linked ? false : WAIT_READ_MS),
  });
  const done = step.at === "wait" && link.data?.linked === true;

  const wait = (address: string) => {
    rememberAddSite(localStore(), { userId, orgId, businessId, site: siteKey(address), at: Date.now() });
    setStep({ at: "wait", address });
  };

  async function check(e: FormEvent) {
    e.preventDefault();
    if (step.at === "bad") return wait(step.address);
    setBusy(true);
    setError("");
    try {
      // `null`: it could not be asked, which is not "not found".
      const answer = await api.post<{ found: boolean | null; address: string }>("/v1/integrations/wordpress/probe", { address: typed });
      if (answer.found) wait(answer.address);
      else setStep({ at: "bad", address: answer.address, unchecked: answer.found === null });
    } catch (err) {
      // A check that could not run is never "not found".
      setError(err instanceof ApiError && err.status < 500 ? err.message : CHECK_FAILED);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="max-w-xl">
      <CardContent className="space-y-4">
        {done ? (
          <>
            <div role="status" className="rounded-md bg-success/10 p-3 text-sm wrap-anywhere">
              <b>{siteKey(step.address)} is connected</b>
              <br />
              Linked to {businessName}.
            </div>
            <p className="text-sm text-muted-foreground">Peakhour is reading the list of your pages. Article ideas appear in Content when it is done.</p>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href="/dashboard/content">Go to Content</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/dashboard/integrations">Done</Link>
              </Button>
            </div>
          </>
        ) : step.at === "wait" ? (
          <>
            <ol className="space-y-4 text-sm">
              <li>
                <b>1. Install the Peakhour.ai plugin</b>
                <p className="text-muted-foreground">This opens the plugin page in your WordPress admin. Select Install, then Activate.</p>
                <Button asChild className="mt-2">
                  <a href={pluginInstallUrl(step.address)} target="_blank" rel="noopener noreferrer">
                    Open my WordPress admin
                  </a>
                </Button>
              </li>
              <li>
                <b>2. Press Connect in the plugin</b>
                <p className="text-muted-foreground">It shows what will be sent first. Then come back here.</p>
              </li>
            </ol>
            <div role="status" className="rounded-md bg-muted p-3 text-sm wrap-anywhere">
              <b>Waiting for {siteKey(step.address)}</b>
              <br />
              This page updates by itself. Keep this tab open until your site is linked.
              {link.isError ? (
                <>
                  <br />
                  We couldn&apos;t check just now. Trying again.
                </>
              ) : null}
            </div>
            <Button variant="outline" onClick={() => setStep({ at: "address" })}>
              Change the address
            </Button>
          </>
        ) : (
          <form className="space-y-3" onSubmit={check}>
            <div className="space-y-1.5">
              <Label htmlFor="wp-address">Website address</Label>
              <Input
                id="wp-address"
                inputMode="url"
                autoComplete="url"
                value={typed}
                disabled={busy}
                onChange={(e) => {
                  setTyped(e.target.value);
                  setError("");
                  if (step.at === "bad") setStep({ at: "address" });
                }}
              />
            </div>
            {step.at === "bad" && step.unchecked ? (
              <p role="alert" className="text-sm text-destructive">
                {SITE_NOT_ASKED}
              </p>
            ) : step.at === "bad" ? (
              <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm">
                <b>We couldn&apos;t find WordPress at this address</b>
                <br />
                Check the spelling. If the site is private or under maintenance, you can still continue and install the plugin yourself.
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">A blog, a shop on WooCommerce, or both.</p>
            )}
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            {roleNote ? <p className="text-sm text-muted-foreground">{roleNote}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy || !typed.trim() || !!roleNote}>
                {step.at === "bad" ? "Continue anyway" : "Continue"}
              </Button>
              <Button asChild variant="outline">
                <Link href="/dashboard/integrations">Cancel</Link>
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
