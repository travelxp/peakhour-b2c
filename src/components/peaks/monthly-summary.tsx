"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tile } from "@/components/console/tile";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { Amount, Chips, MonthPicker, OwnerAdminOnly, PartialNotice, PeaksPageFrame } from "@/components/peaks/record-parts";
import { isOwnerAdminOnly, useMonthlyEmail, useMonthlySummary } from "@/hooks/use-peaks-record";
import { downloadText } from "@/lib/download";
import { useAuth } from "@/providers/auth-provider";
import { fmtNum } from "@/lib/number-format";
import { PeaksAmount } from "@/components/peaks/peaks-text";
import { MONTH_RE, areaLabel, businessPhrase, dayName, lineClock, lineDay, monthIn, monthName, shiftMonth, starterWords, summaryCsv, timesChange, usedChange, type MonthlySummary as Summary } from "@/lib/peaks-record";

const UNREAD = "Couldn't be read";

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-3.5 py-2.5">
        <h2 className="font-display text-base font-semibold">{title}</h2>
        {note ? <span className="text-micro text-muted-foreground">{note}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Line({ label, value, strong }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 border-t px-3.5 py-2 text-sm ${strong ? "font-semibold" : ""}`}>
      <span className="min-w-0">{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </div>
  );
}

const Unread = ({ what }: { what: string }) => <p className="border-t px-3.5 py-2 text-sm text-muted-foreground">We couldn&apos;t read {what}.</p>;

function Bars({ title, rows }: { title: string; rows: Array<{ label: string; peaks: number }> | null }) {
  const top = Math.max(0, ...(rows ?? []).map((r) => r.peaks));
  return (
    <Card title={title}>
      {!rows ? (
        <Unread what="this" />
      ) : (
        <ul className="space-y-1.5 border-t px-3.5 py-2.5 text-sm">
          {rows.map((r, i) => (
            <li key={`${r.label}-${i}`} className="flex items-center gap-2">
              <span className="w-24 shrink-0 truncate" title={r.label}>{r.label}</span>
              <span aria-hidden className="h-2 min-w-0 flex-1 rounded-full bg-muted">
                <span className="block h-2 rounded-full bg-primary" style={{ width: `${top ? Math.round((r.peaks / top) * 100) : 0}%` }} />
              </span>
              <span className="w-20 shrink-0 text-right tabular-nums">
                <Amount value={r.peaks} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const starterLabel = (s: { kind: string | null; name?: string }) => (s.kind === "peakhour" ? "Peakhour" : starterWords(s));

function Jobs({ s }: { s: Summary }) {
  const [all, setAll] = React.useState(false);
  const before = monthName(shiftMonth(s.month, -1), true);
  const jobs = s.jobs ? [...s.jobs].sort((a, b) => b.times - a.times) : null;
  const shown = jobs ? (all ? jobs : jobs.slice(0, 5)) : [];
  return (
    <Card title="Most used jobs" note={`${monthName(s.month, true)} · charged, before Peaks given back`}>
      {!jobs ? (
        <Unread what="the jobs" />
      ) : (
        <>
          <div role="region" aria-label="Most used jobs" tabIndex={0} className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring">
            <table className="w-full text-sm sm:min-w-136">
              <thead>
                <tr className="border-t text-left text-micro text-muted-foreground">
                  <th className="px-3.5 py-2 font-medium">Job</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">Area</th>
                  <th className="px-3 py-2 text-right font-medium">Times</th>
                  <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Peaks each</th>
                  <th className="px-3 py-2 text-right font-medium">Peaks</th>
                  <th className="hidden px-3.5 py-2 text-right font-medium sm:table-cell">vs {before}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((j) => (
                  <tr key={j.useCase ?? j.name} className="border-t">
                    <td className="px-3.5 py-2">
                      {j.name}
                      <span className="block text-micro text-muted-foreground sm:hidden">{areaLabel(j.area)}</span>
                    </td>
                    <td className="hidden px-3 py-2 sm:table-cell">{areaLabel(j.area)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmtNum(j.times)}</td>
                    <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">
                      <Amount value={Math.round(j.peaks / j.times)} />
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <Amount value={j.peaks} />
                    </td>
                    <td className="hidden px-3.5 py-2 text-right sm:table-cell">{timesChange(j.times, j.previousTimes) || "Not compared"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {jobs.length > 5 ? (
            <div className="flex items-center justify-between gap-3 border-t px-3.5 py-2.5">
              <span className="text-micro text-muted-foreground">
                {shown.length} of {jobs.length} jobs
              </span>
              <Button size="sm" variant="outline" aria-expanded={all} onClick={() => setAll((a) => !a)}>
                {all ? "Show fewer" : "Show all"}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}

function PriceRow({ p }: { p: NonNullable<Summary["priceChanges"]>[number] }) {
  const down = p.kind === "lowered";
  // an announced rise whose day has come is said as having happened
  const coming = p.kind === "announced" && !p.started;
  return (
    <div className="border-t px-3.5 py-2 text-sm">
      <p className="font-semibold">
        <span aria-hidden>{down ? "↓ " : "↑ "}</span>
        {p.job} {coming ? "will cost" : "now costs"} <Amount value={p.newPeaks} /> Peaks{coming ? ` from ${dayName(p.date)}` : ""}
      </p>
      <p className="text-muted-foreground">
        {coming ? (
          <>It is <Amount value={p.oldPeaks} /> until then. We tell you 30 days before any price goes up.</>
        ) : (
          <>{down ? "Lowered" : "Up"} from <Amount value={p.oldPeaks} /> on {dayName(p.date)}.</>
        )}
        {p.why ? ` ${p.why}` : ""}
      </p>
    </div>
  );
}

const AMOUNT = /(\uE0B0?\d[\d,]* Peaks?\b|\uE0B0\d[\d,]*)/;

function PreviewText({ text }: { text: string }) {
  return (
    <>
      {text.split(AMOUNT).map((part, i) =>
        i % 2 ? (
          <PeaksAmount key={i}>{part.replace("\uE0B0", "")}</PeaksAmount>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

function EmailCard({ month }: { month: string }) {
  const { read, set } = useMonthlyEmail(month, true);
  const preview = read.data?.preview;
  return (
    <Card title="The email" note="to owners and admins, on the 1st">
      {read.isError ? (
        <div className="border-t p-3">
          <ErrorState what="your email choice" onRetry={() => void read.refetch()} />
        </div>
      ) : !read.data ? (
        <p className="border-t px-3.5 py-2 text-sm text-muted-foreground">Loading…</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 border-t px-3.5 py-2.5">
            <label htmlFor="peaks-monthly-email" className="text-sm">
              <span className="block font-semibold">Email me this summary each month</span>
              <span className="text-muted-foreground">Each owner and admin chooses for themselves. On to begin with.</span>
              {read.data.on && read.data.accountOff ? <span className="block font-medium">Your account emails are off, so this is not sent.</span> : null}
            </label>
            <Switch id="peaks-monthly-email" checked={read.data.on} disabled={set.isPending} onCheckedChange={(on) => set.mutate(on, { onError: () => toast.error("That was not saved. Try again.") })} />
          </div>
          {preview ? (
            <div className="space-y-1.5 border-t bg-muted/40 px-3.5 py-3 text-sm">
              <p className="font-semibold">
                <PreviewText text={preview.subject} />
              </p>
              {preview.lines.map((l) => (
                <p key={l}>
                  <PreviewText text={l} />
                </p>
              ))}
            </div>
          ) : preview === null ? (
            <Unread what="the email's preview" />
          ) : null}
        </>
      )}
    </Card>
  );
}

function Figures({ s, zone, business, open }: { s: Summary; zone: string; business: string; open: (month: string) => void }) {
  const name = monthName(s.month, true);
  const before = monthName(shiftMonth(s.month, -1), true);
  const t = s.totals;
  const change = t && s.previous ? usedChange(t.used, s.previous.used) : null;
  const lastDay = new Date(Date.UTC(Number(s.month.slice(0, 4)), Number(s.month.slice(5)), 0)).getUTCDate();
  const jobs = s.jobs ? [...s.jobs].sort((a, b) => b.peaks - a.peaks) : null;
  const made = jobs?.slice(0, 4) ?? [];
  const rest = jobs?.slice(4) ?? [];
  const end = s.monthEnd;
  const endRead = end?.state === "read" ? end : null;
  const monthlyOnly = !!endRead && endRead.topUpBalance === 0;
  const readOn = endRead && !endRead.onTime ? `read ${lineDay(endRead.readAt, zone)}, ${lineClock(endRead.readAt, zone)}` : null;
  const next = monthName(shiftMonth(s.month, 1), true);
  const byPeakhourOnly = t && s.byStarter?.every((b) => b.kind === "person" || b.kind === "peakhour");
  return (
    <>
      {s.completeFrom && s.partialBefore ? <PartialNotice completeFrom={s.completeFrom} timeZone={zone} /> : null}
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(10rem,1fr))]">
        <Tile
          label="Peaks used"
          {...(t
            ? {
                value: <Amount value={Math.max(0, t.used)} />,
                // using more is not "worse", so the arrow says only which way it went
                ...(change === null ? {} : { delta: { value: `${Math.abs(change)}%`, vs: `vs ${before}`, tone: "flat" as const, arrow: change > 0 ? ("▲" as const) : change < 0 ? ("▼" as const) : ("–" as const), srWord: change > 0 ? "more" : change < 0 ? "less" : "no change" } }),
                source: <><Amount value={t.charged} /> charged, <Amount value={t.givenBack} /> given back{t.estimated ? " · includes estimates" : ""}</>,
              }
            : { na: UNREAD })}
        />
        <Tile
          label="Pieces of work"
          {...(t
            ? {
                value: fmtNum(t.pieces),
                source: (
                  <>
                    {t.pieces ? <span className="block">about <Amount value={Math.round(t.charged / t.pieces)} /> Peaks each</span> : null}
                    <span className="block">{s.freeJobs === null ? "free jobs couldn't be read" : `plus ${fmtNum(s.freeJobs)} free jobs`}</span>
                  </>
                ),
              }
            : { na: UNREAD })}
        />
        <Tile
          label="Started by your team"
          {...(t
            ? t.charged > 0
              ? {
                  value: `${Math.round((t.byPerson / t.charged) * 100)}%`,
                  source: (
                    <>
                      <span className="block"><Amount value={t.byPerson} /> Peaks</span>
                      {byPeakhourOnly ? <span className="block">the rest Peakhour did by itself</span> : null}
                    </>
                  ),
                }
              : { na: "Nothing was charged" }
            : { na: UNREAD })}
        />
        {endRead ? (
          <Tile
            label="Left at month end"
            value={<Amount value={endRead.remaining} />}
            source={
              readOn ??
              (monthlyOnly && endRead.monthlyPeaks > 0 && endRead.remaining <= endRead.monthlyPeaks ? <>of <Amount value={endRead.monthlyPeaks} /> monthly Peaks, which don’t carry over</> : "your balance at the month’s end")
            }
          />
        ) : (
          <Tile label="Left at month end" na={end === null ? UNREAD : s.added ? "Not recorded" : "Counted for the whole account"} source="monthly Peaks don’t carry over" />
        )}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card title={`Your Peaks in ${name}`} note={`1–${lastDay} ${name.slice(0, 3)}`}>
          {s.added ? (
            <>
              <Line label="Monthly Peaks" value={s.added.plan === null ? (s.added.planStatus === "unavailable" ? UNREAD : s.added.planStatus === "not_renewed_yet" ? "Not renewed yet" : s.added.planStatus === "not_applicable" ? "None on this plan" : "Not recorded") : <Amount value={s.added.plan} sign="+" />} />
              <Line
                label={<>Peaks you bought{s.added.packsStatus === "incomplete" ? <span className="block text-micro text-muted-foreground">Some purchases are missing</span> : null}</>}
                value={s.added.bought === null ? UNREAD : <Amount value={s.added.bought} sign="+" />}
              />
              {s.added.bonus ? <Line label="Bonus Peaks" value={<Amount value={s.added.bonus} sign={s.added.bonus > 0 ? "+" : "-"} />} /> : null}
              {s.added.bonus === null ? <Line label="Bonus Peaks" value={UNREAD} /> : null}
            </>
          ) : null}
          <Line label="Charged for work" value={t ? <Amount value={t.charged} sign="-" /> : UNREAD} />
          <Line label="Given back" value={t ? <Amount value={t.givenBack} sign="+" /> : UNREAD} />
          {s.added ? (
            <>
              <Line
                label={<>Left on {readOn ? `${lineDay(endRead!.readAt, zone)}` : `${lastDay} ${name.slice(0, 3)}`}{endRead?.startedAt ? <span className="block text-micro text-muted-foreground">Your new monthly Peaks had been added just before the month ended</span> : null}</>}
                value={endRead ? <Amount value={endRead.remaining} /> : end === null ? UNREAD : "Not recorded"}
                strong
              />
              {endRead?.renewed && monthlyOnly ? (
                <>
                  <Line label={`Monthly Peaks not used, ended ${lastDay} ${name.slice(0, 3)}`} value={<Amount value={endRead.remaining} sign="-" />} />
                  <Line label={`New monthly Peaks on 1 ${next.slice(0, 3)}`} value={<Amount value={endRead.renewed.peaks} sign="+" />} />
                </>
              ) : null}
            </>
          ) : null}
          <div className="flex items-center justify-between gap-3 border-t px-3.5 py-2.5">
            <span className="text-sm text-muted-foreground">Every line behind these figures</span>
            <Button size="sm" variant="outline" asChild>
              <Link href={`/dashboard/peaks/charges?month=${s.month}${business ? `&business=${business}` : ""}`}>Every charge</Link>
            </Button>
          </div>
        </Card>
        <Card title="What the Peaks made" note={name}>
          {!jobs ? (
            <Unread what="what was made" />
          ) : jobs.length === 0 ? (
            <p className="border-t px-3.5 py-2 text-sm text-muted-foreground">Nothing was charged in {name}.</p>
          ) : (
            <>
              {made.map((j) => (
                <Line key={j.useCase ?? j.name} label={<><b>{fmtNum(j.times)} × {j.name}</b><span className="block text-micro text-muted-foreground">{areaLabel(j.area)}</span></>} value={<Amount value={j.peaks} />} />
              ))}
              {rest.length ? <Line label={<><b>Everything else</b><span className="block text-micro text-muted-foreground">{rest.slice(0, 3).map((j) => j.name).join(", ")}</span></>} value={<Amount value={rest.reduce((n, j) => n + j.peaks, 0)} />} /> : null}
            </>
          )}
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Bars title="By business" rows={s.byBusiness?.map((b) => ({ label: b.name ?? (b.scope === "account" ? "Whole account" : "Not recorded"), peaks: b.peaks })) ?? null} />
        <Bars title="By who started it" rows={s.byStarter?.map((b) => ({ label: starterLabel(b), peaks: b.peaks })) ?? null} />
        <Bars title="By area" rows={s.byArea?.map((b) => ({ label: areaLabel(b.area), peaks: b.peaks })) ?? null} />
      </div>

      <Jobs key={s.month} s={s} />

      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Prices that changed" note={name}>
          {!s.priceChanges ? (
            <Unread what="the price changes" />
          ) : s.priceChanges.length === 0 ? (
            <p className="border-t px-3.5 py-2 text-sm text-muted-foreground">No price changed in {name}.</p>
          ) : (
            s.priceChanges.map((p) => <PriceRow key={`${p.useCase}-${p.date}-${p.kind}`} p={p} />)
          )}
          <p className="border-t px-3.5 py-2 text-sm">
            The full list is the <Link href="/dashboard/peaks" className="underline underline-offset-2">rate card</Link>.
          </p>
        </Card>
        <Card title="Earlier months" note="kept for as long as your account">
          {!s.earlier ? (
            <Unread what="the earlier months" />
          ) : s.earlier.length === 0 ? (
            <p className="border-t px-3.5 py-2 text-sm text-muted-foreground">No earlier month has charges.</p>
          ) : (
            s.earlier.map((e) => (
              <div key={e.month} className="flex items-center justify-between gap-3 border-t px-3.5 py-2 text-sm">
                <span>
                  <b className="block">{monthName(e.month)}</b>
                  <span className="text-muted-foreground">
                    <Amount value={Math.max(0, e.used)} /> used · {fmtNum(e.pieces)} pieces of work
                    {e.bought ? <> · <Amount value={e.bought} /> bought</> : e.boughtUnread ? " · purchases couldn’t be read" : null}
                    {e.partial ? " · partial record" : ""}
                  </span>
                </span>
                <Button size="sm" variant="outline" aria-label={`Open ${monthName(e.month)}`} onClick={() => open(e.month)}>
                  Open
                </Button>
              </div>
            ))
          )}
        </Card>
      </div>

      <EmailCard month={s.month} />
    </>
  );
}

function Body({ zone, month, business, set }: { zone: string; month: string; business: string; set: (patch: Record<string, string>) => void }) {
  const summary = useMonthlySummary(month, business, true);
  if (isOwnerAdminOnly(summary.error)) return <OwnerAdminOnly />;
  if (month >= monthIn(new Date(), zone)) {
    return (
      <EmptyState
        title="This month is still running"
        text={<>The figures so far are on <Link href="/dashboard/peaks" className="underline underline-offset-2">Overview</Link>; the summary is ready on the 1st.</>}
      />
    );
  }
  if (summary.isError) return <ErrorState what={`${monthName(month, true)}'s summary`} reason="Your Peaks are not affected." onRetry={() => void summary.refetch()} />;
  if (!summary.data) return <LoadingState shape="tiles" label="Loading the summary" />;
  const businesses = summary.data.businesses;
  return (
    <>
      {businesses && businesses.length > 1 ? (
        <Chips label="Business" value={business} onChange={(b) => set({ business: b })} options={[{ key: "", label: businesses.length === 2 ? "Both" : "All" }, ...businesses.map((b) => ({ key: b.id, label: b.name }))]} />
      ) : null}
      <Figures s={summary.data} zone={zone} business={business} open={(m) => set({ month: m })} />
    </>
  );
}

function SummaryDownload({ month, business, running }: { month: string; business: string; running: boolean }) {
  const summary = useMonthlySummary(month, business, true);
  // ★NO FILE WHILE THE MONTH RUNS: the page shows no summary of it either.
  const data = running || summary.data?.running ? undefined : summary.data;
  return (
    <Button variant="outline" size="sm" className="gap-2" disabled={!data} onClick={() => data && downloadText(summaryCsv(data), `peaks-summary-${month}.csv`, "text/csv;charset=utf-8")}>
      <Download className="size-4" aria-hidden />
      Download
    </Button>
  );
}

export function MonthlySummaryPage() {
  const router = useRouter();
  const pathname = usePathname() ?? "/dashboard/peaks/monthly";
  const search = useSearchParams();
  const text = search?.toString() ?? "";
  const set = React.useCallback(
    (patch: Record<string, string>) => {
      const p = new URLSearchParams(text);
      for (const [k, v] of Object.entries(patch)) {
        if (v) p.set(k, v);
        else p.delete(k);
      }
      router.replace(p.toString() ? `${pathname}?${p}` : pathname, { scroll: false });
    },
    [router, pathname, text],
  );
  const read = (zone: string) => {
    const p = new URLSearchParams(text);
    const current = monthIn(new Date(), zone);
    const asked = p.get("month") ?? "";
    // last month unless the address names another
    return { month: MONTH_RE.test(asked) && asked <= current ? asked : shiftMonth(current, -1), business: p.get("business") ?? "" };
  };
  const { businesses } = useAuth();
  return (
    <PeaksPageFrame
      title="Monthly summary"
      description={(zone) => `What your Peaks paid for in ${zone ? monthName(read(zone).month) : "last month"}${businessPhrase(businesses.map((b) => ({ id: b._id, name: b.name })), search?.get("business") ?? "")}.`}
      actions={(zone) => {
        const { month, business } = read(zone);
        return (
          <div className="flex flex-wrap items-center gap-2">
            <MonthPicker month={month} current={monthIn(new Date(), zone)} onChange={(m) => set({ month: m })} />
            <SummaryDownload month={month} business={business} running={month >= monthIn(new Date(), zone)} />
          </div>
        );
      }}
    >
      {(zone) => <Body zone={zone} {...read(zone)} set={set} />}
    </PeaksPageFrame>
  );
}
