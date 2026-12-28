"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChannelLogo } from "@/components/console/channel-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { useMainBlog } from "@/hooks/use-main-blog";
import { mainBlogKey, saveMainBlog, type BlogDestination } from "@/lib/api/main-blog";
import { fmtNum } from "@/lib/number-format";
import { useAuth } from "@/providers/auth-provider";

const detail = (b: BlogDestination) => [b.address === b.name ? "" : b.address, b.articles === null ? "" : `${fmtNum(b.articles)} ${b.articles === 1 ? "article" : "articles"}`].filter(Boolean).join(", ");

/**
 * "Main blog" in Connected accounts (approved drawing, 2026-12-26). Shown only when the business has two or more blogs, or when the chosen one is
 * disconnected (the choice must then be remade). `connections` is the page's list of connected providers: a connect or disconnect reads again.
 * `expectTwo` (two blog apps connected) shows the loading placeholder. A failed read is said wherever there MAY be two blogs (`mayBeTwo`): the integrations list
 * has one row per app, so two WordPress sites, or a second blog that needs reconnecting, cannot be told from it.
 */
export function MainBlogCard({ connections, expectTwo, mayBeTwo = expectTwo }: { connections: string; expectTwo: boolean; mayBeTwo?: boolean }) {
  const { business } = useAuth();
  const businessId = business?._id ?? null;
  const qc = useQueryClient();
  const key = mainBlogKey(businessId);
  const read = useMainBlog({ version: connections });
  // The pick is the business's own: switching business never carries it over.
  const [picked, setPicked] = useState<{ business: string | null; id: string } | null>(null);
  const save = useMutation({
    mutationFn: saveMainBlog,
    // The save answers with the new overview: it goes straight into the cache, so no screen ticks or shows the old choice, and nothing is read again that
    // could fail and look like a failed save. ★The pick is then dropped, so another admin's later choice shows and Save cannot overwrite it.
    onSuccess: async (data) => {
      await qc.cancelQueries({ queryKey: key });
      if (Array.isArray(data?.blogs)) qc.setQueriesData({ queryKey: key }, data);
      else await qc.invalidateQueries({ queryKey: key });
      setPicked(null);
    },
  });

  // A failed or pending read says nothing about how many blogs there are. With earlier data, that is shown.
  const data = read.data;
  if (data === undefined && read.isError) {
    if (!mayBeTwo) return null;
    return (
      <Card data-testid="main-blog-error">
        <CardContent className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-destructive-on-tint">Your main blog could not be read.</p>
          <Button size="sm" variant="outline" onClick={() => void read.refetch()}>Try again</Button>
        </CardContent>
      </Card>
    );
  }
  if (data === undefined && read.isPending) return expectTwo ? <Skeleton className="h-48 w-full" data-testid="main-blog-loading" /> : null;
  if (!data) return null;
  const { blogs, mainBlog, canChoose } = data;
  const lost = !!mainBlog && !mainBlog.connected;
  if (blogs.length < 2 && !lost) return null;

  const saved = mainBlog?.connected ? mainBlog.connectionId : "";
  const value = picked && picked.business === businessId ? picked.id : saved;
  const pickable = blogs.some((b) => b.connectionId === value && b.connected);
  // With two sites of one kind the publish screens cannot pick between them, so the sentences that say they can are left out (no site picker is approved).
  const sameKind = new Set(blogs.map((b) => b.channel)).size < blogs.length;
  const count = blogs.length === 2 ? "two blogs" : `${fmtNum(blogs.length)} blogs`;

  return (
    <Card data-testid="main-blog-card">
      <CardHeader>
        <CardTitle>
          <h2>Main blog</h2>
        </CardTitle>
        {blogs.length >= 2 && (
          <CardDescription>
            {business?.name ?? "This business"} has {count}.{sameKind ? "" : ` New articles go to the main one unless you pick ${blogs.length === 2 ? "the other" : "another"} when you publish.`}
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {lost && (
          <p role="alert" className="text-sm text-destructive-on-tint">
            Peakhour cannot publish to your main blog{mainBlog.name ? `, ${mainBlog.name},` : ""} right now. Reconnect it{canChoose && blogs.some((b) => b.connected) ? ", or choose another" : ""}.
          </p>
        )}
        {blogs.length > 0 && (
          <RadioGroup aria-label="Main blog" value={value} onValueChange={(id) => setPicked({ business: businessId, id })} disabled={!canChoose}>
            {blogs.map((b) => {
              const id = `main-blog-${b.connectionId}`;
              return (
                <label key={b.connectionId} htmlFor={id} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[[data-state=checked]]:border-primary has-disabled:cursor-default">
                  <RadioGroupItem id={id} value={b.connectionId} disabled={!canChoose || !b.connected} className="mt-1" />
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="break-words text-sm font-medium">{b.name}</span>
                      <ChannelLogo channel={b.channel} showName />
                      {!b.connected && <span className="text-xs text-muted-foreground">Needs reconnecting</span>}
                    </span>
                    {detail(b) && <span className="block break-all text-xs text-muted-foreground">{detail(b)}</span>}
                  </span>
                </label>
              );
            })}
          </RadioGroup>
        )}
        {canChoose && blogs.length > 0 && (
          <Button disabled={!pickable || save.isPending} onClick={() => save.mutate(value)}>
            {save.isPending ? "Saving" : "Save"}
          </Button>
        )}
        {save.isError && <p role="alert" className="text-sm text-destructive-on-tint">{(save.error as Error).message || "Could not save. Try again."}</p>}
        {(mainBlog || !sameKind) && (
          <p className="text-sm text-muted-foreground">
            {mainBlog ? "Articles already published stay where they are." : "Until you choose, each article goes to the blog picked for it, as it does now."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
