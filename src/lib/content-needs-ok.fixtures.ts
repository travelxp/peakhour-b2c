import type { NeedsOkChannel, NeedsOkQueue, NeedsOkRow } from "@/hooks/use-needs-ok";

/** Typed mocks of the NOK contract (queue rows), for tests. */
export const channel = (over: Partial<NeedsOkChannel> & Pick<NeedsOkChannel, "channel" | "name">): NeedsOkChannel => ({
  chosen: true,
  fit: "good",
  fitWhy: "Evening gift posts do best for you.",
  contentType: "Post with 1 photo",
  at: "2099-12-03T13:30:00.000Z",
  suggestedAt: null,
  bestTime: "Thu, 7:00 pm",
  text: "Our Christmas hampers are here.\n\n#ChristmasHamper #KeralaSpices",
  hook: null,
  hashtags: [],
  firstComment: null,
  link: null,
  media: [{ url: "https://cdn.example/a.jpg", kind: "image", alt: "Hamper, front" }],
  checks: [{ ok: true, text: "Fits Instagram: 1 photo, caption under 2,200 characters" }],
  ...over,
});

export const row = (over: Partial<NeedsOkRow> & Pick<NeedsOkRow, "id" | "title">): NeedsOkRow => ({
  kind: "batch",
  origin: "peakhour",
  why: "Christmas is close.",
  madeBy: { label: "Written by Peakhour", job: "sale_or_festival" },
  writtenAt: "2099-11-30T05:00:00.000Z",
  peaksSpent: 40,
  usefulUntil: null,
  usefulWhy: null,
  goesOutAt: "2099-12-03T13:30:00.000Z",
  timePassed: false,
  snoozedUntil: null,
  expected: 3,
  channels: [channel({ channel: "instagram", name: "Instagram", contentType: "Carousel of 3 photos" }), channel({ channel: "facebook", name: "Facebook", fit: "test", chosen: false, at: "2099-12-04T08:00:00.000Z" })],
  canDecide: true,
  cannotDecideWhy: null,
  actions: ["approve", "snooze", "to_drafts", "remove"],
  ...over,
});

export const queue = (items: NeedsOkRow[], over: Partial<NeedsOkQueue> = {}): NeedsOkQueue => ({
  zone: "Asia/Kolkata",
  total: items.length,
  snoozed: 0,
  removed: 0,
  elsewhere: { drafts: 4, scheduled: 9 },
  failed: [],
  items,
  nextCursor: null,
  ...over,
});
