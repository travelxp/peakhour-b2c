"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ActionCostShort } from "@/components/dashboard/action-cost";
import { StatusPill } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { GetIdeasBox } from "../../_components/get-ideas-box";
import { ideaCountWord, openIdeaHref, type HolidayIdeas } from "../../_lib/holiday-ideas";
import { MONTH_LONG, MONTH_SHORT, dayLabel, shipByNote, shortDate, statusWord, weekdayLong, type HolidayItem } from "../../_lib/holiday-view";

/** The small date block on the left: "Jan" over "14". A month-only date shows a dash for the day. */
function DateChip({ item }: { item: HolidayItem }) {
  const ms = item.when.exact ? item.when.targetMs : null;
  const d = ms === null ? null : new Date(ms);
  return (
    <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-md border text-micro leading-tight text-muted-foreground" aria-hidden="true">
      {MONTH_SHORT[d ? d.getUTCMonth() + 1 : item.event.month]}
      <b className="text-base font-semibold text-foreground">{d ? d.getUTCDate() : "–"}</b>
    </span>
  );
}

/** The grey line under a name: the weekday (or the month when only that is known), how many ideas, and why it matters. */
function metaLine(item: HolidayItem, ideaWord: string | null, bold: boolean): React.ReactNode {
  const ms = item.when.exact ? item.when.targetMs : null;
  const parts: React.ReactNode[] = [];
  parts.push(ms !== null ? weekdayLong(ms) : `Some day in ${MONTH_LONG[item.event.month] ?? "the year"}`);
  if (ideaWord) parts.push(bold ? <span key="i" className="font-medium text-foreground">{ideaWord}</span> : ideaWord);
  const ship = shipByNote(item.event);
  if (ship) parts.push(ship);
  if (item.event.relevance) parts.push(item.event.relevance);
  return parts.map((p, n) => <span key={n}>{n ? " · " : null}{p}</span>);
}

export interface HolidayRowProps {
  item: HolidayItem;
  /** null while the idea counts load */
  ideas: HolidayIdeas | null;
  /** the api's flag (same rule as its 400): false hides Get ideas */
  canGet: boolean;
  /** Why a change is not allowed for this person (a role note), or null */
  lockNote: string | null;
  onEdit: (button: HTMLElement) => void;
  /** "The date is sure": saves the date as confirmed */
  onSure: () => void;
  sureBusy: boolean;
  /** a save is running: every change button is off */
  saving: boolean;
  ideasOpen: boolean;
  ideasBusy: boolean;
  onGetIdeas: (button: HTMLElement) => void;
  onIdeasBusy: (busy: boolean) => void;
  onCloseIdeas: () => void;
  ideasReturn: React.RefObject<HTMLElement | null>;
  ideasNote: string | null;
}

/** One date of "Next 60 days" or "Later": what it is, whether it has an idea, and the one thing to do about it. */
export function HolidayRow(p: HolidayRowProps) {
  const { item, ideas, canGet, lockNote } = p;
  const e = item.event;
  const unsure = e.status === "tentative";
  const ideaWord = ideas?.state === "ideas" ? ideaCountWord(ideas.count) : null;
  const hasIdeas = ideas?.state === "ideas" && ideas.count > 0 && !!ideas.ideaId;
  const noIdea = ideas?.state === "none" && canGet;
  const liveTitle = `${hasIdeas ? "Get more ideas" : "Get ideas"} for ${e.name}`;
  // the box keeps the title it opened with until it closes, so a refetch mid-run never renames it
  const [openTitle, setOpenTitle] = useState<string | null>(null);
  const boxTitle = p.ideasOpen && openTitle ? openTitle : liveTitle;
  const openLink = useRef<HTMLAnchorElement | null>(null);
  const editBtn = useRef<HTMLButtonElement | null>(null);
  // where focus goes when the box closes: the pressed button; if a refetch removed it, Open idea; else this row's Edit.
  const [returnTo] = useState<React.RefObject<HTMLElement | null>>(() => ({
    get current() {
      const b = p.ideasReturn.current;
      return b?.isConnected ? b : (openLink.current ?? editBtn.current);
    },
  }));
  // the button leaves (the date stopped making ideas) after this row's box closed: if focus fell to the page, give it to a control still here
  const hadButton = useRef(false);
  const pressedHere = useRef(false);
  useEffect(() => {
    if (p.ideasOpen) pressedHere.current = true;
    if (!canGet && hadButton.current && pressedHere.current && !p.ideasOpen) {
      const a = document.activeElement;
      if (!a || a === document.body) (openLink.current ?? editBtn.current)?.focus();
      pressedHere.current = false;
    }
    hadButton.current = canGet;
  }, [canGet, p.ideasOpen]);

  const meta = unsure ? (
    <>{metaLine(item, ideaWord, true)}{" · "}The date may change. No ideas are made until you say the date is sure.</>
  ) : (
    metaLine(item, ideaWord, true)
  );

  return (
    <div data-holiday-row className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <DateChip item={item} />
        <div className="min-w-0 flex-1 basis-48">
          <h3 className="truncate text-sm font-medium">{e.name}</h3>
          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{meta}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 max-sm:shrink">
          {unsure ? <StatusPill tone="med">Date not sure</StatusPill> : null}
          {noIdea ? <StatusPill tone="med">No idea yet</StatusPill> : null}
          {ideas?.state === "ideas" && ideas.ideaId ? (
            <Button asChild size="sm" variant="outline"><Link ref={openLink} href={openIdeaHref(ideas.ideaId)} aria-label={`Open idea for ${e.name}`}>Open idea</Link></Button>
          ) : null}
          {unsure ? (
            <Button size="sm" variant="outline" disabled={!!lockNote || p.saving} title={lockNote ?? undefined} onClick={p.onSure}>{p.sureBusy ? "Saving…" : "The date is sure"}</Button>
          ) : null}
          {canGet ? (
            <Button size="sm" variant={hasIdeas ? "ghost" : noIdea ? "default" : "outline"} disabled={!!p.ideasNote || p.ideasBusy} title={p.ideasNote ?? undefined} aria-expanded={p.ideasOpen} aria-label={liveTitle} onClick={(ev) => { setOpenTitle(liveTitle); p.onGetIdeas(ev.currentTarget); }}>
              {hasIdeas ? "Get more ideas" : "Get ideas"}<ActionCostShort action="contentIdeas" prefix=" · " />
            </Button>
          ) : null}
          <Button ref={editBtn} size="sm" variant="ghost" disabled={!!lockNote || p.saving || (p.ideasBusy && p.ideasOpen)} title={lockNote ?? undefined} aria-label={`Edit ${e.name}`} onClick={(ev) => p.onEdit(ev.currentTarget)}>Edit</Button>
        </div>
      </div>
      <GetIdeasBox
        open={p.ideasOpen}
        onClose={p.onCloseIdeas}
        onBusy={p.onIdeasBusy}
        label={boxTitle}
        fixedTopic={`${e.name}${item.when.exact && item.when.targetMs !== null ? `, ${dayLabel(item.when.targetMs)}` : ""}`}
        forEventKey={item.key}
        intro="Peakhour looks at this date, your goal, your products and customer questions, then adds up to 7 new ideas to Ideas, skipping any close to what this date already has. Nothing is written or posted."
        returnFocusTo={returnTo}
      />
    </div>
  );
}

/** One date in the closed section: passed, postponed or cancelled. It offers Edit, and for a passed date with no next date saved, "Add the 2027 date". */
export function ClosedRow({ item, lockNote, saving, onEdit, onAddYear }: { item: HolidayItem; lockNote: string | null; saving: boolean; onEdit: (button: HTMLElement) => void; onAddYear: (button: HTMLElement) => void }) {
  const e = item.event;
  const word = statusWord(e.status);
  const closed = e.status === "postponed" || e.status === "cancelled";
  const passed = item.when.passedThisYear;
  const next = item.when.targetMs;
  const passedOn = item.when.passedMs !== null ? `Passed on ${shortDate(item.when.passedMs)}` : `Passed in ${MONTH_LONG[e.month]}`;
  let line: React.ReactNode;
  if (closed) line = <>No ideas are made for it{passed ? ` · ${passedOn}` : ""}</>;
  else if (item.when.needsNextYearDate) line = <>{passedOn} · no date for next year, so Peakhour only knows the month</>;
  else line = <>{passedOn}{next !== null && item.when.exact ? ` · next one is ${dayLabel(next)} ${new Date(next).getUTCFullYear()}` : ""}</>;
  return (
    <div data-holiday-row className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-48">
        <h3 className="truncate text-sm font-medium">{e.name}</h3>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{line}</p>
      </div>
      {word && closed ? <StatusPill tone="med">{word}</StatusPill> : null}
      {item.when.needsNextYearDate && !closed ? (
        <Button size="sm" variant="outline" disabled={!!lockNote || saving} title={lockNote ?? undefined} onClick={(ev) => onAddYear(ev.currentTarget)}>Add the {item.when.nextYear} date</Button>
      ) : null}
      <Button size="sm" variant="ghost" disabled={!!lockNote || saving} title={lockNote ?? undefined} aria-label={`Edit ${e.name}`} onClick={(ev) => onEdit(ev.currentTarget)}>Edit</Button>
    </div>
  );
}
