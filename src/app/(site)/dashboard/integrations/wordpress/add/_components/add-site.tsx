"use client";

/**
 * "Add your WordPress site" (L-5, the approved Console drawing): address, then waiting for the site, then connected. Linking itself happens where it
 * always did: Connect in the plugin, then the claim page. This page only starts that, and watches the connections list.
 */
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { integrationsListQuery } from "@/lib/nav-queries";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { localStore, pluginInstallUrl, rememberAddSite, siteKey } from "@/lib/wordpress-add-site";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Integration } from "../../../_components/shared";

/** How often the waiting page reads the connections list (only while the tab is visible). */
const WAIT_READ_MS = 5_000;

type Step = { at: "address" } | { at: "bad"; address: string } | { at: "wait"; address: string };

/** Is this site the business's connected WordPress? A connection is named by its host. */
function connectedAt(rows: Integration[] | undefined, address: string): boolean {
  const wp = rows?.find((r) => r.provider === "wordpress");
  if (!wp) return false;
  const host = siteKey(address).split("/")[0];
  const hosts = [
    ...(wp.connected && wp.account ? [wp.account.externalId] : []),
    ...(wp.accounts ?? []).filter((a) => a.status === "active").map((a) => a.externalId ?? ""),
  ];
  return hosts.some((h) => siteKey(h).split("/")[0] === host);
}

export function AddWordPressSite({ userId, orgId, businessId, businessName }: { userId: string; orgId: string; businessId: string; businessName: string }) {
  const [step, setStep] = useState<Step>({ at: "address" });
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const roleNote = useRoleNote("manage", "add a website");

  const list = useQuery({
    ...integrationsListQuery(orgId, businessId),
    enabled: step.at === "wait",
    staleTime: 0,
    refetchInterval: (q) => (step.at === "wait" && !connectedAt(q.state.data?.integrations, step.address) ? WAIT_READ_MS : false),
  });
  const done = step.at === "wait" && connectedAt(list.data?.integrations, step.address);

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
      const answer = await api.post<{ found: boolean; address: string }>("/v1/integrations/wordpress/probe", { address: typed });
      if (answer.found) wait(answer.address);
      else setStep({ at: "bad", address: answer.address });
    } catch (err) {
      // A check that could not run is never "not found".
      setError(err instanceof ApiError ? err.message : "The address could not be checked. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="max-w-xl">
      <CardContent className="space-y-4">
        {done ? (
          <>
            <div role="status" className="rounded-md bg-success/10 p-3 text-sm">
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
            <div role="status" className="rounded-md bg-muted p-3 text-sm">
              <b>Waiting for {siteKey(step.address)}</b>
              <br />
              This page updates by itself. Keep this tab open until your site is linked.
              {list.isError ? (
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
                onChange={(e) => {
                  setTyped(e.target.value);
                  setError("");
                  if (step.at === "bad") setStep({ at: "address" });
                }}
              />
            </div>
            {step.at === "bad" ? (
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
