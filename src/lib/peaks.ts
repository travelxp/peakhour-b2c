/**
 * Server-side helper for fetching country-resolved Peaks top-up packs from the
 * peakhour-api `GET /v1/platform/peaks` endpoint. Powers the marketing /peaks
 * page. Mirrors lib/pricing.ts: the API resolves the caller's country (query →
 * Vercel `x-vercel-ip-country` header → DEFAULT) and returns the publicly
 * priced packs in the matching currency.
 *
 * The list is EMPTY until ops prices + publishes a pack — the page renders a
 * "Peaks are managed with your plan" fallback in that case, never a broken table.
 */

import { unstable_cache as cache } from "next/cache";
import { fmtNum } from "@/lib/number-format";
import { cache as perRequest } from "react";
import { ApiReadError, createFailureHold } from "@/lib/failure-hold";
import { SERVER_READ_TIMEOUT_MS } from "@/lib/server-read-timeout";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

export interface PeakPack {
  key: string;
  name: string;
  tagline?: string;
  description?: string;
  /** Peaks this pack adds. */
  credits: number;
  /** One-time price as a decimal string (e.g. "5.00"). */
  amount: string;
  currency: string;
  displayPrefix?: string;
  // The api also sends `highlight` (cfg_addons.display.highlight). It is left
  // off this type on purpose: "Best value" is derived from the unit prices
  // (`lib/peaks-pack-unit-price`), because the stored flag sat on a pack that
  // was not the cheapest per 1,000 Peaks.
}

export interface PeaksResponse {
  country: string;
  packs: PeakPack[];
}

const peaksHold = createFailureHold(SERVER_READ_TIMEOUT_MS);

async function fetchPeaksOrThrow(country: string): Promise<PeaksResponse> {
  // Entered only on a cache miss or refresh, so a hold never hides a cached value.
  return peaksHold(country, async () => {
    // ★THROWS on any failure so the cache below never keeps one (2026-12-31
    // audit; the `lib/catalog` pattern).
    const res = await fetch(
      `${API_URL}/v1/platform/peaks?country=${encodeURIComponent(country)}`,
      { next: { revalidate: 300, tags: ["platform-peaks"] }, signal: AbortSignal.timeout(SERVER_READ_TIMEOUT_MS) },
    );
    if (!res.ok) throw new ApiReadError("peaks", res.status);
    const json = (await res.json()) as { ok?: boolean; data?: PeaksResponse };
    if (!json.ok || !json.data) throw new Error("peaks malformed response");
    return { country: json.data.country, packs: json.data.packs ?? [] };
  });
}

const getCachedPeaks = cache(fetchPeaksOrThrow, ["platform-peaks"], {
  // Tag-based revalidate — a future CMS addon supersede can invalidate via
  // revalidateTag("platform-peaks"), same pattern as platform-pricing.
  revalidate: 300,
  tags: ["platform-peaks"],
});

/** The country's packs, or `null` when they could not be read. Only a good
 *  response is cached; after two failed reads in a row the API is left alone
 *  for `FAILURE_HOLD_MS` (`lib/failure-hold`).
 *  ★`perRequest`: the page and the Header share one read. */
export const getPeaks = perRequest(async (country: string): Promise<PeaksResponse | null> => {
  if (!API_URL) return null;
  try {
    return await getCachedPeaks(country);
  } catch {
    return null;
  }
});

/** "$5" / "₹399" — drops trailing .00 but keeps real cents. */
export function formatPackPrice(p: PeakPack): string {
  const n = Number(p.amount);
  const num = Number.isNaN(n)
    ? p.amount
    : fmtNum(n, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `${p.displayPrefix ?? ""}${num}`;
}

/**
 * A unit price (per 1,000 Peaks) in this pack's money: "$0.90" / "₹74.95".
 * Same locale as `formatPackPrice` so the two lines on a card match, but always
 * two decimals ("$0.9" reads as a typo on a price). With no `displayPrefix` it
 * falls back to the currency code, never a bare number.
 */
export function formatPackUnitPrice(p: Pick<PeakPack, "currency" | "displayPrefix">, unit: number): string {
  const num = fmtNum(unit, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return p.displayPrefix ? `${p.displayPrefix}${num}` : `${p.currency} ${num}`;
}
