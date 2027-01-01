import type { PreviewView } from "@/lib/api/creative-studio";
import { ADS_COPY as C } from "@/lib/studio-easy-copy";
import type { LightBox } from "@/lib/studio-first-light";

/** Pure helpers of the designed ads on the simple Make page. */

/** Past this a store's product name no longer reads inside a sentence. */
export const THING_MAX = 40;

/** The product as a sentence names it: its own name, or "" (the copy then says "product", or nothing) when there is none or it is a paragraph. */
export function adThing(title: string | null | undefined): string {
  const t = (title ?? "").trim();
  return t.length > THING_MAX ? "" : t;
}

/**
 * The product ONE ad is named by. An ad of a set shows the product its plan names, which need not be the set's first: on 2027-01-01 an ad of a
 * coffee table was offered as "Move or resize the Arlo Artisan Console Table". One product: its name. Several: "" (the copy says "product").
 * Not told by the api: `fallback`, the set's first product, as before.
 */
export function adThingOf(ad: { products?: string[] } | null | undefined, fallback: string): string {
  const shown = ad?.products;
  if (!shown || shown.length === 0) return fallback;
  return shown.length === 1 ? adThing(shown[0]) : "";
}

/** The line under one box while the ads are made: the api's own stage, never a guess from time. */
export function adCaption(box: LightBox, preview: PreviewView | undefined, thing: string): string {
  if (box.state === "ready") return C.stage.ready;
  if (box.state === "failed") return C.stage.failed;
  const ad = preview?.ad;
  if (!ad || ad.stage === "idea") return C.stage.idea;
  return ad.stage === "designing" ? C.stage.designing(ad.headline) : C.stage.checking(adThingOf(ad, thing));
}

/** The words with a post, when the api gives none: the ad's own, so each ad's differ and nothing is made up. */
export const adWords = (p: PreviewView | undefined): string => [p?.ad?.headline ?? p?.headline, p?.ad?.small ?? p?.offer].filter(Boolean).join("\n");

/** Days apart, on the same clock time. */
export const SPREAD_DAYS = 3;

const parts = (at: Date, timeZone: string) => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const n = (k: string) => Number(p.find((x) => x.type === k)?.value ?? 0);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"));
};

/** `days` later at the same wall-clock time in the business's zone (a clock change in between does not move the hour). */
export function laterDays(at: Date, days: number, timeZone: string): Date {
  const wanted = parts(at, timeZone) + days * 86_400_000;
  const guess = new Date(at.getTime() + days * 86_400_000);
  return new Date(guess.getTime() + (wanted - parts(guess, timeZone)));
}
