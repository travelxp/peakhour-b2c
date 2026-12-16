import { Check, CircleHelp, FileQuestion, Minus, X } from "lucide-react";
import { KitCompare } from "@/components/concept/kit";
import { PeakhourWordmark } from "@/components/shared/peakhour-logo";
import type { CellValue, ComparisonCell, ComparisonContent, ComparisonVendor } from "./content-types";
import { linkAttrs, safeHref } from "./safe-href";

/**
 * The cell vocabulary (Bible 7.4). Each value has its own icon AND word, so colour is never the only signal, and
 * "Not documented" is a different thing from "Not supported": a vendor that does not publish something has not been
 * shown to lack it, so it is never rendered as "No".
 */
const CELL: Record<CellValue, { label: string; icon: typeof Check; cls: string; meaning: string }> = {
  yes: {
    cls: "chip ok kit-chip",
    label: "Yes",
    icon: Check,
    meaning: "For a vendor: its own public documentation says it does this. For Peakhour: our own evidence says it does, and the claim is approved.",
  },
  partial: {
    cls: "chip wait kit-chip",
    label: "Partial",
    icon: Minus,
    meaning: "It does part of this, or only on some plans or setups. The note says which. For Peakhour this rests on our own evidence.",
  },
  "not-documented": {
    cls: "chip kit-chip",
    label: "Not documented",
    icon: FileQuestion,
    meaning: "We found nothing public either way. This is not the same as No.",
  },
  "not-supported": {
    cls: "chip no kit-chip",
    label: "Not supported",
    icon: X,
    meaning: "The vendor's own documentation says it does not do this.",
  },
  unknown: {
    cls: "chip dash kit-chip",
    label: "Unknown",
    icon: CircleHelp,
    meaning: "We have not checked yet. Nothing is claimed.",
  },
};

const ORDER: CellValue[] = ["yes", "partial", "not-documented", "not-supported", "unknown"];

function CellChip({ value }: { value: CellValue }) {
  const c = CELL[value];
  const Icon = c.icon;
  return (
    <span className={c.cls}>
      <Icon aria-hidden strokeWidth={2.75} />
      {c.label}
    </span>
  );
}

function VendorName({ v }: { v: ComparisonVendor }) {
  // The Peakhour column is the official artwork, never a typed name (brand-guard).
  if (v.isPeakhour) {
    return (
      <span className="inline-flex">
        <PeakhourWordmark className="h-4 w-auto" />
        <span className="sr-only">{v.name}</span>
      </span>
    );
  }
  return <>{v.name}</>;
}

function CellBody({ cell }: { cell: ComparisonCell }) {
  return (
    <div className="kit-cell">
      <CellChip value={cell.value} />
      {cell.note && <span>{cell.note}</span>}
      {cell.source ? (
        <span>
          <a href={safeHref(cell.source.href)} {...linkAttrs(cell.source.href)} className="kit-inl">
            {cell.source.label}
          </a>
          {cell.observedAt && (
            <>
              {" "}
              · seen <time dateTime={cell.observedAt}>{cell.observedAt}</time>
            </>
          )}
        </span>
      ) : cell.value === "unknown" || cell.value === "not-documented" ? null : (
        // A claim (Yes, Partial, Not supported) with no source is flagged, never silently shown.
        <span className="kit-miss">Source missing</span>
      )}
    </div>
  );
}

/**
 * Dimensions down, vendors across, in the kit's comparison table. Every cell prints its value as an icon AND a word, so colour
 * is never the only signal; on a phone the table scrolls sideways inside its own labelled region.
 */
export function ComparisonTable({ comparison }: { comparison: ComparisonContent }) {
  const { vendors, rows, lastChecked } = comparison;
  return (
    <div>
      <ul role="list" aria-label="What each answer means" className="kit-legend">
        {ORDER.map((v) => (
          <li key={v}>
            <CellChip value={v} />
            <span>{CELL[v].meaning}</span>
          </li>
        ))}
      </ul>

      <KitCompare
        caption={`Side-by-side comparison, last checked ${lastChecked}`}
        columns={vendors.map((v) => ({ key: v.id, label: <VendorName v={v} /> }))}
        rows={rows.map((r) => ({
          header: r.dimension,
          cells: Object.fromEntries(vendors.map((v) => [v.id, <CellBody key={v.id} cell={r.cells[v.id] ?? { value: "unknown" as const }} />])),
        }))}
      />

      <p className="kit-foot">
        Last checked: <time dateTime={lastChecked}>{lastChecked}</time>. Every cell with a source links to it and shows the date we read it.
      </p>
    </div>
  );
}
