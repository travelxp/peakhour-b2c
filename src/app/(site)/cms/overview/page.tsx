"use client";

import Link from "next/link";
import { useStaffList } from "@/hooks/use-support";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TicketCheck, AlertCircle, Clock, CheckCircle2, UserRound } from "lucide-react";

export default function CmsOverviewPage() {
  // One read: the first page of the queue carries the count of every chip.
  const q = useStaffList({ tab: "open" });
  const counts = q.data?.pages[0]?.counts;
  const n = (v: number | undefined) => (q.isError && !counts ? "?" : (v ?? "..."));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">CMS Overview</h1>
        <p className="text-sm text-muted-foreground">Internal administration dashboard for Peakhour.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Open tickets</CardTitle>
            <AlertCircle className="size-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-warning-on-tint">{n(counts?.open)}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Mine</CardTitle>
            <UserRound className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{n(counts?.mine)}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Waiting on customer</CardTitle>
            <Clock className="size-4 text-state-progress" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-state-progress-on-tint">{n(counts?.waiting)}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Done</CardTitle>
            <CheckCircle2 className="size-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-success-on-tint">{n(counts?.done)}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/cms/support">
          <Card className="cursor-pointer transition-colors hover:bg-muted/50">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <TicketCheck className="size-5" />
                Support
              </CardTitle>
              <CardDescription>Tickets from every business, the most urgent and longest waiting first.</CardDescription>
            </CardHeader>
          </Card>
        </Link>
      </div>
    </div>
  );
}
