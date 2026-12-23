import { fmtNum } from "@/lib/number-format";
/**
 * "How customers found you" on the Presence home (`GET /v1/presence/found-by`): the listing's latest month of search terms, split into
 * searches for the business's name and searches for what it sells. The words for every state live here (no jsdom in this repo's tests).
 *
 * ★A THRESHOLD IS NEVER A COUNT, a month the network has not sent is "not available yet", and brand terms the api could not work out are
 * said out loud: nothing here turns "we do not know" into a share.
 */

export interface FoundBySide {
  searches: number;
  sharePct: number | null;
  examples: string[];
}

export type FoundByResponse =
  | { state: "no_answer"; reason: "no_month" | "no_counted_terms" | "read_failed" }
  | { state: "unassertable"; month: string; reason: "no_brand_terms" | "unusable_brand_terms"; message: string }
  | { state: "ready"; month: string; brand: FoundBySide; nonBrand: FoundBySide; thresholdTerms: number; brandTerms: string[]; termsSource: "owner" | "seeded" };

export type FoundByView =
  | { kind: "none"; text: string }
  | { kind: "unassertable"; text: string }
  | {
      kind: "meters";
      month: string;
      rows: Array<{ key: "brand" | "nonBrand"; title: string; examples: string; count: string; sharePct: number }>;
      note: string | null;
    };

const count = (n: number): string => fmtNum(n);

export function foundByView(res: FoundByResponse | undefined, networkLabel: string): FoundByView | null {
  if (!res) return null;
  if (res.state === "no_answer") {
    if (res.reason === "read_failed") return { kind: "none", text: "We could not read your business name just now, so searches cannot be split yet." };
    if (res.reason === "no_counted_terms") return { kind: "none", text: `${networkLabel} only said that each search happened "fewer than" a few times this month, so there is no count to split.` };
    return { kind: "none", text: `${networkLabel} has not sent this listing's search words yet. They arrive once a month.` };
  }
  if (res.state === "unassertable") return { kind: "unassertable", text: res.message };
  const total = res.brand.searches + res.nonBrand.searches;
  const share = (s: FoundBySide): number => s.sharePct ?? (total > 0 ? Math.round((s.searches / total) * 100) : 0);
  const quoted = (xs: string[]) => xs.map((x) => `“${x}”`).join(", ");
  return {
    kind: "meters",
    month: res.month,
    rows: [
      { key: "brand", title: "Searched for your name", examples: quoted(res.brand.examples), count: `${count(res.brand.searches)} · ${share(res.brand)}%`, sharePct: share(res.brand) },
      { key: "nonBrand", title: "Searched for what you sell", examples: quoted(res.nonBrand.examples), count: `${count(res.nonBrand.searches)} · ${share(res.nonBrand)}%`, sharePct: share(res.nonBrand) },
    ],
    note: res.thresholdTerms > 0 ? `${res.thresholdTerms} ${res.thresholdTerms === 1 ? "search" : "searches"} ${networkLabel} reported only as "fewer than" a few are left out.` : null,
  };
}
