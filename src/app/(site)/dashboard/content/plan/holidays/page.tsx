"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { PlanTabs } from "../_components/plan-tabs";
import { planApi, planKeys } from "../_lib/plan-api";
import { holidayIdeasOf, holidayKey, holidayMakesIdeas } from "../_lib/holiday-ideas";
import { LATER_SHOWN, MONTH_LONG, coverageBanner, dayLabel, groupHolidays, sameDateIdentity, sameEvent, type HolidayItem, type SeasonalEvent } from "../_lib/holiday-view";
import { HolidayEditPanel, type EditTarget } from "./_components/holiday-edit-panel";
import { ClosedRow, HolidayRow } from "./_components/holiday-row";

interface OrgDetails {
  _id: string;
  /** What the list was read at (the list's own counter): a save names it and is refused (409) if someone else saved the list since. Absent counts as 0. */
  taxonomyVersion?: number;
  taxonomy?: { seasonalEvents?: SeasonalEvent[] } | null;
}

/** Ideas are made only for a date that is going ahead: not postponed, cancelled, not sure, or kept for one region. The api answers the same way (its own flag wins). */
const localCanGet = (e: SeasonalEvent): boolean => e.status !== "postponed" && e.status !== "cancelled" && e.status !== "tentative" && e.region === undefined;

/**
 * Content > Plan > Holidays and events. One question: is each day covered? Each date says whether a post idea exists, and the gap is one press away.
 * Saves are atomic: each Edit, Remove, "The date is sure" or Add is one PUT /v1/dashboard/org with the whole list (the row is the unit of work).
 * Boxes (Get ideas, the edit panel, the remove question) exist only after their button is pressed.
 */
export default function SeasonalEventsPage() {
  const { org, business } = useAuth();
  const qc = useQueryClient();
  const lockNote = useRoleNote("edit", "add or edit dates");
  const ideasNote = useRoleNote("edit", "get ideas");

  const orgKey = ["plan-holidays-org", org?._id, business?._id] as const;
  // The list changes only by this page's own saves or by Reload: a background read (focus, reconnect) would move the version under an open edit panel.
  const orgQ = useQuery({
    queryKey: orgKey,
    queryFn: () => api.get<OrgDetails>("/v1/dashboard/org"),
    enabled: !!org?._id,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  // how many ideas each date has and the best one to open: one read for the whole list. A failed read is shown as a failure, never as "No idea yet".
  const ideaStats = useQuery({ queryKey: planKeys.holidays, queryFn: planApi.holidays, enabled: !!org?._id, staleTime: 30_000, retry: false });

  // the row whose Get ideas box is open: by its place in the list AND its key, so a list that moved under it never opens the box on another row
  const [ideasFor, setIdeasFor] = useState<{ index: number; key: string } | null>(null);
  const ideasBtn = useRef<HTMLElement | null>(null);
  // a paid run is going: no row can open another box (it would unmount the running form and lose its result)
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const editReturn = useRef<HTMLElement | null>(null);
  // focus goes back to the button that opened the panel; if that row moved or went (a new date, a remove), to the first list's heading
  const [editReturnTo] = useState<React.RefObject<HTMLElement | null>>(() => ({
    get current() {
      const b = editReturn.current;
      return b?.isConnected ? b : document.getElementById("hol-next");
    },
  }));
  const [showAllLater, setShowAllLater] = useState(false);
  const [sureIndex, setSureIndex] = useState<number | null>(null);
  // the edit panel holds words that are not saved: the other Edit and Add buttons wait
  const [dirty, setDirty] = useState(false);
  const openCount = useRef(0);

  const events = orgQ.data?.taxonomy?.seasonalEvents ?? [];
  // one save at a time: a second press while one is in flight is refused here (the ref answers before the next render), and every Save, Remove, "The date is sure" and Add is off meanwhile
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [conflict, setConflict] = useState<string | null>(null);

  /**
   * One save of the whole list. `build` gets the LATEST list (the cache, not what an earlier render closed over) and returns the new list, or a sentence when the date it is
   * about is gone. The write names the version the list was read at, so the api refuses it (409) if someone else saved since: the page then says so and offers Reload.
   */
  async function commit(build: (list: SeasonalEvent[]) => { next: SeasonalEvent[]; done: string; renames?: Array<{ from: string; to: string }> } | string | { refuse: string }) {
    if (savingRef.current) throw new Error("A save is already running.");
    const cur = qc.getQueryData<OrgDetails>(orgKey);
    if (!cur) throw new Error("Your dates have not loaded yet.");
    const plan = build(cur.taxonomy?.seasonalEvents ?? []);
    // refused with a reason about what was typed (a date already in the list): said in the panel, nothing sent
    if (typeof plan === "object" && "refuse" in plan) throw new Error(plan.refuse);
    // the date it is about is gone or changed since it was opened: said at the top with Reload, nothing sent
    if (typeof plan === "string") {
      setConflict(plan);
      throw new Error(plan);
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const saved = await api.put<{ ideasRelinked?: boolean; version?: number } | undefined>("/v1/dashboard/org", {
        // an edited date keeps its ideas: the api re-keys them old to new (only when the saved list agrees)
        taxonomy: { seasonalEvents: plan.next, ...(plan.renames?.length ? { seasonalEventRenames: plan.renames } : {}) },
        taxonomyVersion: cur.taxonomyVersion ?? 0,
      });
      setConflict(null);
      // the idea counts follow the list (an added, edited or removed date changes what they are counted for)
      void qc.invalidateQueries({ queryKey: planKeys.holidays });
      // the list is saved either way: if reading it back fails, the page holds what it just saved (and its new version) instead of calling a saved list a failed save
      try {
        qc.setQueryData(orgKey, await api.get<OrgDetails>("/v1/dashboard/org"));
      } catch {
        qc.setQueryData<OrgDetails>(orgKey, { ...cur, taxonomy: { ...cur.taxonomy, seasonalEvents: plan.next }, taxonomyVersion: saved?.version ?? (cur.taxonomyVersion ?? 0) + 1 });
      }
      // if its ideas could not follow a renamed date, say so instead of a plain success
      if (saved?.ideasRelinked === false) toast.warning("Saved. Its ideas still sit under the old name. Try saving again.");
      else toast.success(plan.done);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const msg = "Someone else saved changes while you were editing. Open the newest version before you go on.";
        setConflict(msg);
        throw new Error(msg);
      }
      const msg = err instanceof ApiError && err.message ? err.message : "Save failed. Please try again.";
      toast.error(msg);
      throw new Error(msg);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const GONE = "That date was changed or removed by someone else. Open the newest version before you go on.";
  // a save about an existing date applies to the place it had in the list when it was opened, and only if the entry there is still that very entry
  const entryAt = (list: SeasonalEvent[], index: number | null, opened: SeasonalEvent | null): number | null => (index !== null && opened && sameEvent(list[index], opened) ? index : null);
  const dupMessage = (e: SeasonalEvent) => `${e.name} in ${MONTH_LONG[e.month]} is already in your list. Edit that one instead.`;
  async function saveEdited(updated: SeasonalEvent) {
    const target = editing;
    await commit((list) => {
      if (!target?.event) {
        if (list.some((e) => sameDateIdentity(e, updated))) return { refuse: dupMessage(updated) };
        return { next: [...list, updated], done: `Added ${updated.name}` };
      }
      const at = entryAt(list, target.index, target.event);
      if (at === null) return GONE;
      if (list.some((e, i) => i !== at && sameDateIdentity(e, updated))) return { refuse: dupMessage(updated) };
      // the edit target is known here, so a changed name or month is a rename, not a remove and an add
      return { next: list.map((e, i) => (i === at ? updated : e)), done: `Updated ${updated.name}`, renames: holidayKey(list[at]) !== holidayKey(updated) ? [{ from: holidayKey(list[at]), to: holidayKey(updated) }] : [] };
    });
  }

  async function removeEdited() {
    const target = editing;
    if (!target?.event) return;
    await commit((list) => {
      const at = entryAt(list, target.index, target.event);
      return at === null ? GONE : { next: list.filter((_, i) => i !== at), done: `Removed ${list[at].name}` };
    });
  }

  async function dateIsSure(item: HolidayItem) {
    setSureIndex(item.index);
    try {
      await commit((list) => {
        const at = entryAt(list, item.index, item.event);
        if (at === null) return GONE;
        const sure: SeasonalEvent = { ...list[at] };
        delete sure.status;
        return { next: list.map((e, i) => (i === at ? sure : e)), done: `${list[at].name} is on: ideas can be made for it` };
      });
    } catch {
      // the toast or the banner is already shown; the row keeps its button so it can be pressed again
    } finally {
      setSureIndex(null);
    }
  }

  // Reload reads the newest list and keeps the panel open with what was typed: the panel is pointed at the same date in the new list (or, if that date is gone, at "add it again").
  const reload = async () => {
    setConflict(null);
    const res = await orgQ.refetch();
    if (res.isError || !res.data) {
      setConflict("Could not read the newest version. Try Reload again.");
      return;
    }
    const fresh = res.data.taxonomy?.seasonalEvents ?? [];
    setEditing((cur) => {
      if (!cur?.event) return cur;
      const k = holidayKey(cur.event);
      const at = fresh.findIndex((e) => holidayKey(e) === k);
      return at < 0 ? { ...cur, event: null, index: null, gone: true } : { ...cur, event: fresh[at], index: at };
    });
  };

  const openEdit = (item: HolidayItem | null, btn: HTMLElement | null, addYear?: string) => {
    editReturn.current = btn;
    setEditing({ event: item?.event ?? null, index: item?.index ?? null, openId: ++openCount.current, addYear });
  };
  const closeEdit = () => setEditing(null);

  // Add a date is offered only once the list has been read: a save sends the WHOLE list, so adding to a list that failed to load would erase it.
  const header = (canAdd: boolean) => (
    <PageHeader
      title="Plan"
      description="The days your customers care about, and whether you have a post ready for each one."
      actions={<Button disabled={!canAdd || !!lockNote || saving || dirty} title={lockNote ?? undefined} onClick={(e) => openEdit(null, e.currentTarget)}>Add a date <span className="font-normal opacity-75">· free</span></Button>}
    />
  );

  if (orgQ.isPending) {
    return (
      <PageShell>
        {header(false)}
        <PlanTabs />
        <LoadingState shape="list" label="Loading your dates" />
      </PageShell>
    );
  }
  // The whole page is replaced by the failure only when there is nothing to show. A failed read of the newest version (Reload, or a refresh) with a list in hand is a line above it.
  if (orgQ.isError && !orgQ.data) {
    return (
      <PageShell>
        {header(false)}
        <PlanTabs />
        <ErrorState what="your dates" reason="Nothing was changed." onRetry={() => void orgQ.refetch()} />
      </PageShell>
    );
  }

  const groups = groupHolidays(events);
  const stats = ideaStats.isPending ? undefined : ideaStats.data;
  const ideasOf = (key: string): number | null => {
    if (ideaStats.isPending || ideaStats.isError) return null;
    const h = holidayIdeasOf(stats, false, key);
    return h.state === "ideas" ? h.count : 0;
  };
  const makes = (i: HolidayItem) => holidayMakesIdeas(stats, i.key, localCanGet(i.event));
  const banner = coverageBanner(groups, ideasOf, makes);
  const laterShown = showAllLater ? groups.later : groups.later.slice(0, LATER_SHOWN);
  const firstLater = groups.later[0];

  const renderRow = (item: HolidayItem) => (
    <HolidayRow
      key={item.index}
      item={item}
      ideas={ideaStats.isPending ? null : holidayIdeasOf(ideaStats.data, ideaStats.isError, item.key)}
      canGet={makes(item)}
      lockNote={lockNote}
      ideasNote={ideasNote}
      onEdit={(btn) => openEdit(item, btn)}
      onSure={() => void dateIsSure(item)}
      sureBusy={sureIndex === item.index}
      saving={saving || dirty}
      ideasOpen={ideasFor?.index === item.index && ideasFor.key === item.key}
      ideasBusy={ideasBusy}
      onGetIdeas={(btn) => { ideasBtn.current = btn; setIdeasFor({ index: item.index, key: item.key }); }}
      onIdeasBusy={setIdeasBusy}
      onCloseIdeas={() => setIdeasFor(null)}
      ideasReturn={ideasBtn}
    />
  );

  return (
    <PageShell>
      {header(true)}
      <PlanTabs />

      {lockNote ? <p role="status" className="rounded-lg border bg-muted/40 px-4 py-2.5 text-sm"><b>You can look, not change.</b> Ask an owner or admin to add or edit dates.</p> : null}
      {ideaStats.isError && events.length > 0 ? <ErrorState what="how many ideas each date has" reason="Nothing was changed." onRetry={() => void ideaStats.refetch()} /> : null}
      {banner ? (
        <p role="status" className="rounded-lg border bg-muted/40 px-4 py-2.5 text-sm">
          <b>Nothing is planned for {banner.uncovered} of the next {banner.of} holidays.</b> {banner.firstName} is first, {banner.firstWhen}.
        </p>
      ) : null}

      {orgQ.isError && orgQ.data ? <ErrorState what="the newest version of your dates" reason="What is shown may be out of date. Nothing was changed." onRetry={() => void orgQ.refetch()} /> : null}
      {conflict ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm">
          <span className="min-w-0 flex-1"><b>{conflict.startsWith("Someone else saved") ? "Someone else saved changes while you were editing." : "This list has changed."}</b>{" "}{conflict.replace("Someone else saved changes while you were editing. ", "")}</span>
          <Button size="sm" variant="outline" onClick={() => void reload()}>Reload</Button>
        </div>
      ) : null}

      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-3.5">
            {events.length === 0 ? (
              <EmptyState title="No dates yet" text="Add the holidays and days that matter to your customers, and ideas will follow them." action={<Button size="sm" disabled={!!lockNote || saving || dirty} title={lockNote ?? undefined} onClick={(e) => openEdit(null, e.currentTarget)}>Add a date</Button>} />
            ) : null}
            {events.length > 0 ? (
            <>
            <section aria-labelledby="hol-next" className="rounded-lg border bg-card px-4 py-1">
              <div className="flex items-baseline gap-2 pt-3">
                <h2 id="hol-next" tabIndex={-1} className="font-display text-[0.9375rem] font-semibold outline-none">Next 60 days</h2>
                <span className="ml-auto text-sm text-muted-foreground">{groups.next.length} {groups.next.length === 1 ? "date" : "dates"}</span>
              </div>
              {groups.next.length ? (
                <div className="divide-y">{groups.next.map(renderRow)}</div>
              ) : (
                <p className="py-3 text-sm text-muted-foreground">
                  Nothing in the next 60 days.{firstLater ? ` Your next date is ${firstLater.event.name}${firstLater.when.exact && firstLater.when.targetMs !== null ? `, ${dayLabel(firstLater.when.targetMs)}` : ""}.` : ""}
                </p>
              )}
            </section>

            {groups.later.length ? (
              <section aria-labelledby="hol-later" className="rounded-lg border bg-card px-4 py-1">
                <div className="flex items-baseline gap-2 pt-3">
                  <h2 id="hol-later" className="font-display text-[0.9375rem] font-semibold">Later</h2>
                  <span className="ml-auto text-sm text-muted-foreground">{laterShown.length} of {groups.later.length} shown</span>
                </div>
                <div className="divide-y">{laterShown.map(renderRow)}</div>
                {groups.later.length > LATER_SHOWN ? (
                  <Button size="sm" variant="ghost" className="my-2" aria-expanded={showAllLater} onClick={() => setShowAllLater((v) => !v)}>
                    {showAllLater ? "Show fewer" : `Show all ${groups.later.length}`}
                  </Button>
                ) : null}
              </section>
            ) : null}

            {groups.closed.length ? (
              <details className="rounded-lg border bg-card px-4 py-3">
                <summary className="cursor-pointer text-sm font-medium">Past, postponed and cancelled · {groups.closed.length}</summary>
                <div className="mt-1 divide-y">
                  {groups.closed.map((item) => (
                    <ClosedRow key={item.index} item={item} lockNote={lockNote} saving={saving || dirty} onEdit={(btn) => openEdit(item, btn)} onAddYear={(btn) => openEdit(item, btn, String(item.when.nextYear))} />
                  ))}
                </div>
              </details>
            ) : null}
            </>
            ) : null}
          </div>

          <div className="flex min-w-0 flex-col gap-3.5">
            <HolidayEditPanel target={editing} busy={saving} onClose={closeEdit} onSave={saveEdited} onRemove={removeEdited} onDirtyChange={setDirty} returnFocusTo={editReturnTo} />
            <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="hol-source">
              <h2 id="hol-source" className="font-display text-[0.9375rem] font-semibold">Where these dates come from</h2>
              <p className="text-sm text-muted-foreground">Your list started from Peakhour&apos;s own calendar for your country. Anything you add or change stays as you left it.</p>
            </section>
          </div>
      </div>
    </PageShell>
  );
}
