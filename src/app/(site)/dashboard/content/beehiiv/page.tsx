"use client";

import { TabPanelStubs } from "@/components/dashboard/tab-panel-stubs";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { ChannelPage } from "@/components/content/channel-page";
import { useSyncProvider } from "@/hooks/use-sync-provider";
import { unreadView } from "@/lib/newsletter-view";
import { useEnqueueJob, useJobs } from "@/hooks/use-jobs";
import { useAuth } from "@/providers/auth-provider";
import { SENTIMENT_CONFIG, label } from "@/lib/content-labels";
import { useDataTable, FacetedFilter, DataTablePagination } from "@/components/molecules/data-table";
import { DataToolbar, DataToolbarSearch } from "@/components/molecules/data-table/data-toolbar";
import type { FacetedFilterOption } from "@/components/molecules/data-table";
import { getContentColumns, type Draft } from "./columns";
import { Button } from "@/components/ui/button";
import { PriceButton } from "@/components/console/price-button";
import { EmptyState, ErrorState } from "@/components/console/page-states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { LayoutGrid, List } from "lucide-react";
import { RepurposeSheet } from "@/components/repurpose/repurpose-sheet";
import type { RepurposeSource } from "@/lib/api/repurpose";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { flexRender } from "@tanstack/react-table";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BUCKET_LABEL, KIND_LABEL, STAYS_USEFUL, bucketCounts, type IssueBucket } from "@/lib/newsletter-view";
import { NEWSLETTER_COVERAGE_KEY, NEWSLETTER_OVERVIEW_KEY } from "@/lib/api/newsletter-page";
import { CONTENT_FETCH_LIMIT, ContentStats } from "./_components/shared";
import { ArticleCard } from "./_components/cards";
import { NewsletterOverviewTab } from "./_components/overview";
import { WhatYouCover } from "./_components/coverage";

/** The one tab strip (E7) is the channel frame's: Overview, then these. The URL's `?tab=` holds the key. */
const SECTION_KEYS = { issues: "issues", cover: "cover" } as const;

const TAB_ORDER: ReadonlyArray<IssueBucket | "all"> = ["all", "reuse", "could", "notfit", "unread"];

const unreadRows = (rows: Draft[]): Draft[] => rows.map((d) => unreadView(d));

export default function ContentPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, business } = useAuth();
  const prefs = user?.preferences ?? null;
  const [view, setView] = useState<"card" | "table">("table");
  // "Write an issue" busy guard: creates a blank idea, then routes into the strategist write flow.
  const [creatingDraft, setCreatingDraft] = useState(false);
  // Sheet state lives at page level so it survives any row re-render during the sheet's open lifecycle.
  const [repurposeSource, setRepurposeSource] = useState<RepurposeSource | null>(null);
  const reuse = (draftId: string) => setRepurposeSource({ type: "draft", draftId });
  const contentColumns = useMemo(() => getContentColumns(prefs, (draftId) => setRepurposeSource({ type: "draft", draftId })), [prefs]);

  const enqueueJob = useEnqueueJob();
  // a reading job already running: Read and Finish stay off until it ends (the server also dedupes by key, but a person should see why nothing starts)
  const { data: activeJobs } = useJobs("active");
  const activeRead = useMemo(() => activeJobs?.rows?.find((j) => j.kind === "content_analyse" && (j.status === "pending" || j.status === "running")), [activeJobs?.rows]);
  const writeNote = useRoleNote("edit", "write an issue");

  const { sync: syncBeehiiv, syncing } = useSyncProvider("beehiiv", {
    onEnqueue: () => {
      // The data lands later via the runner; this marks the cache so the next read picks up the new state.
      for (const key of [["content-stats"], ["content-library-all"], NEWSLETTER_OVERVIEW_KEY, NEWSLETTER_COVERAGE_KEY]) void queryClient.invalidateQueries({ queryKey: key });
    },
  });

  // "Write an issue": create a blank manual idea and route into the strategist write flow (the generator defaults to a newsletter).
  async function handleWriteFromScratch() {
    if (creatingDraft) return;
    setCreatingDraft(true);
    try {
      const idea = await api.post<{ _id: string }>("/v1/content/ideas", { title: "Untitled newsletter" });
      router.push(`/dashboard/strategist/${idea._id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't start a new issue");
      setCreatingDraft(false);
    }
    // On success we navigate away, so no need to clear creatingDraft.
  }

  const { data: stats, isPending: statsLoading, isError: statsError, isFetching: statsFetching, refetch: refetchStats } = useQuery({
    queryKey: ["content-stats"],
    queryFn: () => api.get<ContentStats>("/v1/content/stats"),
  });

  // The last 500 issues in one call, each with a rules-based channel fit (no model call, no Peaks).
  const { data: libraryRes, isLoading: libraryLoading, isError: libraryError, refetch: refetchLibrary } = useQuery({
    queryKey: ["content-library-all"],
    queryFn: () =>
      api.get<Draft[]>("/v1/content/library", {
        limit: String(CONTENT_FETCH_LIMIT),
        sort: "publishedAt_desc",
        includeRepurposeFit: "true",
      }),
    select: unreadRows,
  });

  const { data: orgData } = useQuery({
    queryKey: ["dashboard-org"],
    queryFn: () => api.get<{ taxonomy?: { contentTypes?: string[] } }>("/v1/dashboard/org"),
    staleTime: 300_000,
  });
  const taxonomyContentTypes = useMemo(() => orgData?.taxonomy?.contentTypes || [], [orgData]);

  const sentimentOptions: FacetedFilterOption[] = useMemo(() => Object.entries(SENTIMENT_CONFIG).map(([k, v]) => ({ value: k, label: v.label })), []);
  const kindOptions: FacetedFilterOption[] = useMemo(() => Object.entries(KIND_LABEL).map(([value, text]) => ({ value, label: text })), []);
  const aboutOptions: FacetedFilterOption[] = useMemo(() => taxonomyContentTypes.map((t) => ({ value: t, label: label(undefined, t) })), [taxonomyContentTypes]);
  const staysOptions: FacetedFilterOption[] = useMemo(
    () => [
      { value: "evergreen", label: STAYS_USEFUL.evergreen },
      { value: "1month", label: STAYS_USEFUL["1month"] },
      { value: "1week", label: STAYS_USEFUL["1week"] },
      { value: "24h", label: "A day" },
    ],
    [],
  );

  const { table, globalFilter, setGlobalFilter } = useDataTable({
    data: libraryRes || [],
    columns: contentColumns,
    getRowId: (row) => row._id,
    pageSize: 20,
  });

  const library = useMemo(() => libraryRes ?? [], [libraryRes]);
  const counts = useMemo(() => bucketCounts(library), [library]);
  const bucketFilter = table.getColumn("bucket")?.getFilterValue();
  const activeTab: IssueBucket | "all" = typeof bucketFilter === "string" ? (bucketFilter as IssueBucket) : "all";
  const hasActiveFilters = table.getState().columnFilters.length > 0 || !!globalFilter;

  /**
   * Start reading. `untagged` reads the issues not read yet; `incomplete` finishes the half-read ones and leaves the rest alone. Each issue is charged once
   * (the api's reading rate card row); one stable key per business means a second press while one is running returns the same job.
   * The reset-everything mode is not offered here.
   */
  function startAnalysis(mode: "untagged" | "incomplete") {
    if (!business?._id) {
      toast.error("Pick a business first.");
      return;
    }
    enqueueJob.mutate(
      { kind: "content_analyse", params: { mode }, idempotencyKey: `content_analyse:${business._id}:${mode}` },
      {
        onSuccess: (data) => {
          for (const key of [["content-stats"], ["content-library-all"], NEWSLETTER_OVERVIEW_KEY, NEWSLETTER_COVERAGE_KEY]) void queryClient.invalidateQueries({ queryKey: key });
          toast.success("Reading started. Follow it in Activity.");
          router.push(`/dashboard/tasks?jobId=${data.jobId}`);
        },
        onError: (err: Error) => {
          toast.error(err.message || "Couldn't start reading. Nothing was charged.");
        },
      },
    );
  }

  function clearFilters() {
    table.resetColumnFilters();
    setGlobalFilter("");
  }

  const businessReady = !!business?._id;
  const sections = useMemo(
    () => [
      { key: SECTION_KEYS.issues, label: "Issues", count: stats?.total },
      { key: SECTION_KEYS.cover, label: "What you cover" },
    ],
    [stats?.total],
  );

  return (
    <TooltipProvider>
      <ChannelPage
        channel="beehiiv"
        description="How the last issue did, and which old issues are worth using again. From Beehiiv."
        headerActions={
          <>
            <PriceButton variant="outline" price={0} onClick={() => syncBeehiiv()} disabled={syncing || !businessReady} aria-busy={syncing}>
              {syncing ? "Getting new issues…" : "Get new issues"}
            </PriceButton>
            <Button onClick={handleWriteFromScratch} disabled={creatingDraft || !businessReady || writeNote !== null} title={writeNote ?? undefined} aria-busy={creatingDraft}>
              {creatingDraft ? "Starting…" : "Write an issue"}
            </Button>
          </>
        }
        sections={sections}
        overview={
          <NewsletterOverviewTab
            stats={stats}
            statsLoading={statsLoading}
            statsError={statsError}
            statsFetching={statsFetching}
            onRetryStats={() => void refetchStats()}
            onRead={startAnalysis}
            reading={enqueueJob.isPending}
            activeJobId={activeRead?._id ?? null}
            onReuse={reuse}
          />
        }
      >
        {(section) => (
          <>
            {section === SECTION_KEYS.issues ? (
              <div className="space-y-4">
                <Tabs value={activeTab} onValueChange={(v) => table.getColumn("bucket")?.setFilterValue(v === "all" ? undefined : v)}>
                  <DataToolbar
                    search={<DataToolbarSearch aria-label="Search issues" placeholder="Search issues…" value={globalFilter} onChange={(e) => setGlobalFilter(e.target.value)} className="h-8" />}
                    tabs={
                      <>
                        <TabsList>
                          {TAB_ORDER.map((k) => (
                            <TabsTrigger key={k} value={k} className="gap-1.5">
                              {k === "all" ? "All" : BUCKET_LABEL[k]}
                              <Badge variant="secondary" className="rounded-sm px-1.5 text-micro">{counts[k]}</Badge>
                            </TabsTrigger>
                          ))}
                        </TabsList>
                        <TabPanelStubs values={[...TAB_ORDER]} />
                      </>
                    }
                    filters={
                      <>
                        <FacetedFilter column={table.getColumn("contentFormat")} title="Kind" options={kindOptions} align="start" />
                        <FacetedFilter column={table.getColumn("contentType")} title="About" options={aboutOptions} align="start" />
                        <FacetedFilter column={table.getColumn("sentiment")} title="Tone" options={sentimentOptions} align="start" />
                        <FacetedFilter column={table.getColumn("shelfLife")} title="Stays useful" options={staysOptions} align="start" />
                        {hasActiveFilters ? (
                          <Button variant="ghost" size="sm" onClick={clearFilters} className="h-8">Clear all</Button>
                        ) : null}
                      </>
                    }
                    actions={
                      <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as "card" | "table")}>
                        <ToggleGroupItem value="table" aria-label="List" className="h-8 w-8 p-0"><List className="size-4" /></ToggleGroupItem>
                        <ToggleGroupItem value="card" aria-label="Cards" className="h-8 w-8 p-0"><LayoutGrid className="size-4" /></ToggleGroupItem>
                      </ToggleGroup>
                    }
                  />
                </Tabs>

                {libraryLoading ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <Card key={i}>
                        <CardContent className="space-y-3 p-4">
                          <Skeleton className="h-4 w-3/4" />
                          <Skeleton className="h-3 w-1/2" />
                          <Skeleton className="h-2 w-full" />
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                ) : libraryError ? (
                  <ErrorState what="your issues" reason="Nothing was changed in Beehiiv." onRetry={() => void refetchLibrary()} />
                ) : library.length === 0 ? (
                  <EmptyState title="No issues yet" text="Connect Beehiiv, or get new issues if it is already connected, to see them here." action={<Button asChild><Link href="/dashboard/integrations">Connect Beehiiv</Link></Button>} />
                ) : table.getRowModel().rows.length === 0 ? (
                  <EmptyState title="No issue matches" text="Try fewer filters." action={<Button variant="outline" onClick={clearFilters}>Clear all</Button>} />
                ) : view === "card" ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {table.getRowModel().rows.map((row) => (
                      <ArticleCard key={row.original._id} draft={row.original} onClick={() => router.push(`/dashboard/content/beehiiv/${row.original._id}`)} onRepurpose={() => reuse(row.original._id)} />
                    ))}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        {table.getHeaderGroups().map((headerGroup) => (
                          <TableRow key={headerGroup.id}>
                            {headerGroup.headers.map((header) => {
                              const meta = header.column.columnDef.meta as { thClassName?: string } | undefined;
                              return (
                                <TableHead key={header.id} className={meta?.thClassName}>
                                  {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                                </TableHead>
                              );
                            })}
                          </TableRow>
                        ))}
                      </TableHeader>
                      <TableBody>
                        {table.getRowModel().rows.map((row) => (
                          <TableRow key={row.id} className="group cursor-pointer hover:bg-muted/50" onClick={() => router.push(`/dashboard/content/beehiiv/${row.original._id}`)}>
                            {row.getVisibleCells().map((cell) => {
                              const meta = cell.column.columnDef.meta as { tdClassName?: string } | undefined;
                              return (
                                <TableCell key={cell.id} className={`**:data-[slot=badge]:font-normal! ${meta?.tdClassName ?? ""}`}>
                                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                </TableCell>
                              );
                            })}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}

                {table.getRowModel().rows.length > 0 ? <DataTablePagination table={table} /> : null}
              </div>
            ) : null}

            {section === SECTION_KEYS.cover ? <WhatYouCover /> : null}
          </>
        )}
      </ChannelPage>
      <RepurposeSheet
        open={repurposeSource !== null}
        onOpenChange={(o) => {
          if (!o) setRepurposeSource(null);
        }}
        source={repurposeSource}
      />
    </TooltipProvider>
  );
}
