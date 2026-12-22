"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** A WordPress site that is not linked to a business yet. */
export interface UnboundSite {
  connectionId: string;
  site: string | null;
}

const KEY = ["wordpress-unbound-sites"] as const;

/**
 * In an account with several businesses, a WordPress site that is not linked to one is refused by the plugin
 * until an owner or admin chooses which business it belongs to. Renders nothing otherwise.
 */
export function WordPressBusinessCard() {
  const { org, orgs, businesses } = useAuth() as {
    org?: { _id: string };
    orgs?: Array<{ _id: string; role?: string }>;
    businesses?: Array<{ _id: string; name: string }>;
  };
  const role = orgs?.find((o) => o._id === org?._id)?.role;
  const canChange = role === "owner" || role === "admin";
  const qc = useQueryClient();
  const sites = useQuery({
    queryKey: KEY,
    enabled: canChange && (businesses?.length ?? 0) > 1,
    queryFn: () => api.get<UnboundSite[]>("/v1/auth/businesses/unbound-sites"),
    staleTime: 30_000,
  });
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  if (!canChange || (businesses?.length ?? 0) < 2) return null;
  if (sites.isError) {
    return (
      <p role="alert" data-testid="wp-business-card-error" className="text-sm text-destructive">
        Could not check whether your WordPress sites are linked to a business. Reload the page to try again.
      </p>
    );
  }
  if (!sites.data?.length) return null;

  async function save(connectionId: string) {
    const businessId = choice[connectionId];
    if (!businessId) return;
    setSaving(connectionId);
    setError(null);
    try {
      await api.post("/v1/auth/businesses/bind-connection-business", { connectionId, businessId });
      await qc.invalidateQueries({ queryKey: KEY });
    } catch (e: unknown) {
      setError((e as { message?: string })?.message ?? "Could not link the site. Try again.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <Card data-testid="wp-business-card">
      <CardHeader>
        <CardTitle>Choose a business for your WordPress site</CardTitle>
        <CardDescription>
          This site isn&apos;t linked to a business yet, so the plugin can&apos;t use Peakhour. Choose which business it belongs to.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        {sites.data.map((s) => (
          <div key={s.connectionId} className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{s.site ?? "WordPress site"}</span>
            <select
              aria-label={`Business for ${s.site ?? "this site"}`}
              className="h-9 rounded-md border bg-background px-2 text-sm"
              value={choice[s.connectionId] ?? ""}
              onChange={(e) => setChoice((c) => ({ ...c, [s.connectionId]: e.target.value }))}
            >
              <option value="">Choose a business</option>
              {(businesses ?? []).map((b) => (
                <option key={b._id} value={b._id}>{b.name}</option>
              ))}
            </select>
            <Button size="sm" disabled={!choice[s.connectionId] || saving === s.connectionId} onClick={() => save(s.connectionId)}>
              Link site
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
