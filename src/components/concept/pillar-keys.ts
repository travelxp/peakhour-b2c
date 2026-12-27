import type { ReleaseStatus } from "@/lib/seo/types";

/** Plain types for the pillar pages. A module that holds data imports from here, never from a "use client" or JSX module. */
export type PillarKey = "commerce" | "content" | "growth" | "support" | "presence";

export type MockKey =
  | "chat"
  | "rails"
  | "catalogue"
  | "voice"
  | "week"
  | "fan"
  | "plan"
  | "daily"
  | "confirm"
  | "convo"
  | "hindi"
  | "cod"
  | "gbp"
  | "reviews"
  | "search";

/** What a job, or the page, is worth on the page: from the capability record, never from the artifact. */
export type PillarStatus = Extract<ReleaseStatus, "live" | "beta"> | "soon";

export type PillarJob = {
  title: string;
  /** The one-line promise. */
  headline: string;
  body: string;
  mock: MockKey;
  /** The capability record's status for this job (live shows no chip). */
  status: PillarStatus;
};

/**
 * One connector in "Connects to". `record` is what the capability registry says (live, beta or soon); `key` is the catalog key
 * the page asks for the runtime badge. "catalog" is for a connector the registry has no record of: it shows as live only when
 * the catalog publishes it and does not mark it coming soon.
 */
export type PillarConnector = {
  key?: string;
  name: string;
  logo: string;
  record: "live" | "beta" | "soon" | "catalog";
};

export type PillarConcept = {
  key: PillarKey;
  /** "Peakhour Commerce" */
  kicker: string;
  /** The H1 in two parts: the first line, and the yellow second line. */
  h1: [string, string];
  lede: string;
  /** What the page is worth as a whole (Support: soon, Presence: beta). Live shows no chip. */
  status: PillarStatus;
  /** One plain sentence under the lede when the page is not fully live. */
  statusNote?: string;
  pains: [string, string, string];
  jobs: [PillarJob, PillarJob, PillarJob];
  steps: [{ title: string; body: string }, { title: string; body: string }, { title: string; body: string }];
  /** One line per other pillar, in the order they are shown. */
  team: { key: PillarKey; note: string }[];
  connects: PillarConnector[];
  /** The artifact's questions, in its order, with the status wording the records require. */
  faqs: { q: string; a: string }[];
};
