import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ChannelFitEntry, CleanupGroup, MediaItem, StorageUsage } from "@/lib/api/media";
import type { UploadRow } from "@/lib/drive/upload-engine";

vi.mock("@/lib/api", () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(), getWithMeta: vi.fn() }, ApiError: class extends Error {}, API_BASE_URL: "https://api.example" }));
vi.mock("@/hooks/use-credits", () => ({ useCreditsBalance: vi.fn(), useCreditsRateCard: () => ({ data: { useCases: [{ useCase: "creative.image_reference", free: false, creditMultiplier: 58 }] }, isError: false }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { FileTile } = await import("./file-tile");
const { FileDetail } = await import("./file-detail");
const { CleanupPanel } = await import("./cleanup-view");
const { TrashList } = await import("./trash-view");
const { StoragePanel } = await import("./storage-view");
const { UploadTray } = await import("./upload-tray");
const { DrivePrivacyView } = await import("./drive-privacy-card");
const { listState } = await import("./files-view");

/**
 * Component tests for the Drive page's STATES, read as the text and attributes a person gets (not snapshots). Time is injected (`now`), so no
 * assertion depends on the clock or the locale: "24 days left" is a subtraction, not a formatted date.
 */

const NOW = new Date("2026-11-04T12:00:00.000Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();
const flat = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

function file(over: Partial<MediaItem> = {}): MediaItem {
  return {
    id: "m1",
    publicUrl: "https://m.test/a.png",
    mimeType: "image/png",
    name: "Gold tin with marigolds",
    kind: "image",
    visibility: "published",
    shared: false,
    sizeBytes: 3_100_000,
    width: 3000,
    height: 3000,
    source: "uploaded",
    describeState: "described",
    usedInCount: 0,
    usedIn: [],
    createdAt: minutesAgo(60),
    ...over,
  };
}
const tile = (item: MediaItem, over: Partial<Parameters<typeof FileTile>[0]> = {}) =>
  renderToStaticMarkup(<FileTile item={item} now={NOW} open={false} checked={false} canSelect onOpen={() => {}} onCheck={() => {}} {...over} />);

describe("a tile Peakhour is still naming", () => {
  it("shimmers and says what it is doing, by kind: image, video, document", () => {
    const cases: Array<[Partial<MediaItem>, string]> = [
      [{ kind: "image" }, "Studying your image…"],
      [{ kind: "video", mimeType: "video/mp4", publicUrl: "https://m.test/a.mp4" }, "Watching your video…"],
      [{ kind: "document", mimeType: "application/pdf", visibility: "private", publicUrl: undefined }, "Reading your document…"],
    ];
    for (const [over, line] of cases) {
      for (const describeState of ["pending", "describing"] as const) {
        const html = tile(file({ name: "IMG_4512.jpg", describeState, createdAt: minutesAgo(1), ...over }));
        expect(flat(html)).toContain(line);
        expect(html.match(/drive-shine/g)!.length).toBeGreaterThanOrEqual(2);
        expect(html).toContain('role="status"');
      }
    }
  });

  it("never says AI processing or analysing", () => {
    const html = tile(file({ describeState: "pending", createdAt: minutesAgo(1) }));
    expect(flat(html)).not.toMatch(/AI processing|analys/i);
  });

  it("shows no shimmer for a finished file, a file the describer will not read, or one that has waited past the window", () => {
    for (const over of [{ describeState: "described" as const }, { describeState: "not_described" as const }, { describeState: "pending" as const, createdAt: minutesAgo(16) }]) {
      const html = tile(file({ createdAt: minutesAgo(1), ...over }));
      expect(html).not.toContain("drive-shine");
      expect(html).not.toContain('role="status"');
    }
  });

  it("a file waiting 14 minutes still shimmers, one waiting 16 does not", () => {
    expect(tile(file({ describeState: "pending", createdAt: minutesAgo(14) }))).toContain("drive-shine");
    expect(tile(file({ describeState: "pending", createdAt: minutesAgo(16) }))).not.toContain("drive-shine");
  });

  it("the shimmer stops moving under prefers-reduced-motion", () => {
    const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8").replace(/\s+/g, " ");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.drive-shine \{ animation: none;/);
    expect(css).toMatch(/\.drive-shine \{[^}]*animation: drive-shine/);
  });
});

describe("a settled tile", () => {
  it("says how many places it is used, or that it is not used yet, and shows its name and badge", () => {
    expect(flat(tile(file({ usedInCount: 2 })))).toContain("Used in 2 places");
    expect(flat(tile(file({ usedInCount: 1 })))).toContain("Used in 1 place");
    const unused = flat(tile(file()));
    expect(unused).toContain("Not used yet");
    expect(unused).toContain("Gold tin with marigolds");
    expect(unused).toContain("Image");
  });

  it("badges a video with its length and a private document as private", () => {
    expect(flat(tile(file({ kind: "video", mimeType: "video/mp4", durationSeconds: 24 })))).toContain("Video 0:24");
    expect(flat(tile(file({ kind: "document", mimeType: "application/pdf", visibility: "private", publicUrl: undefined })))).toContain("PDF, private");
  });

  it("a private file has no image to load; a published image does, with its alt text", () => {
    expect(tile(file({ kind: "document", mimeType: "application/pdf", visibility: "private", publicUrl: undefined }))).not.toContain("<img");
    expect(tile(file({ altText: "A gold tin on cream cloth" }))).toContain('alt="A gold tin on cream cloth"');
  });

  it("offers a select box only to someone who may change files, and marks the open file", () => {
    expect(tile(file())).toContain('aria-label="Select Gold tin with marigolds"');
    expect(tile(file(), { canSelect: false })).not.toContain("Select Gold tin");
    expect(tile(file(), { open: true })).toContain('aria-pressed="true"');
    expect(tile(file())).toContain('aria-label="Open Gold tin with marigolds"');
  });
});

function detail(item: MediaItem, over: Partial<Parameters<typeof FileDetail>[0]> = {}, zone?: { hoursTimeZone: string | null; businessTimeZone: string | null }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (zone) qc.setQueryData(["inbox-desk", "team-zone", "b1"], zone);
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <FileDetail item={item} now={NOW} canEdit onPatch={async () => {}} onTrash={() => {}} trashing={false} onReplaced={() => {}} {...over} />
    </QueryClientProvider>,
  );
}

describe("the file panel", () => {
  it("links each place a file is used to the thing that uses it", () => {
    const html = detail(
      file({
        usedInCount: 3,
        usedIn: [
          { kind: "page", refId: "p1", label: "Our story" },
          { kind: "idea", refId: "i1" },
          { kind: "ad_creative", refId: "a1", published: true },
        ],
      }),
    );
    expect(html).toContain('href="/dashboard/pages/p1"');
    expect(html).toContain('href="/dashboard/strategist/i1"');
    expect(html).toContain('href="/dashboard/growth/campaigns"');
    expect(flat(html)).toContain("Page: Our story");
    expect(flat(html)).toContain("Ad, live");
    expect(flat(html)).toMatch(/Used in/);
  });

  it("shows share links as one plain-text row, and an unknown kind without crashing or an empty href", () => {
    const html = detail(
      file({
        usedInCount: 2,
        usedIn: [
          { kind: "share", refId: "s1", count: 5 },
          { kind: "hologram", refId: "h1" } as never,
        ],
      }),
    );
    expect(flat(html)).toContain("Share links (5)");
    expect(flat(html)).toContain("Somewhere in Peakhour");
    expect(html).not.toContain('href=""');
    expect(html).not.toMatch(/<a [^>]*>[^<]*Share links/);
    expect(html).not.toMatch(/<a [^>]*>[^<]*Somewhere in Peakhour/);
  });

  it("says a file is not used anywhere yet, and when the list is longer than the panel shows", () => {
    expect(flat(detail(file()))).toContain("Not used anywhere yet");
    expect(flat(detail(file({ usedInCount: 25, usedIn: [{ kind: "page", refId: "p1" }] })))).toContain("and 24 more");
  });

  it("lists where a file fits, best first, and says plainly where it does not", () => {
    const channelFit: ChannelFitEntry[] = [
      { channel: "instagram", fit: "good" },
      { channel: "facebook", fit: "possible" },
      { channel: "x", fit: "poor", reason: "too large" },
    ];
    const text = flat(detail(file({ channelFit })));
    expect(text).toContain("Fits");
    expect(text).toContain("Instagram");
    expect(text).toContain("Facebook, with care");
    expect(text).toContain("Not for X: too large");
    expect(flat(detail(file()))).not.toContain("Fits");
  });

  it("offers Use in a post, Make variations with its most and Download (the drawn file panel)", () => {
    const html = detail(file({ id: "m9", name: "Hamper" }));
    const text = flat(html);
    expect(text).toContain("Use in a post");
    expect(text).toContain("Download");
    // 4 previews at the reference row's 58 = 232, shown as the next 5 up
    expect(text).toContain("Make variations · up to 350 Peaks");
    expect(html).toContain('href="/dashboard/studio?start=scratch&amp;reference=m9&amp;referenceName=Hamper"');
    expect(html).toContain("/dashboard/content/create?photo=https%3A%2F%2Fm.test%2Fa.png");
  });

  it("a Private file cannot be used in a post, and says why; a document has neither Make variations nor Use in a post", () => {
    const priv = flat(detail(file({ visibility: "private", publicUrl: undefined })));
    expect(priv).toContain("Private files have no public link");
    const doc = detail(file({ kind: "document", mimeType: "application/pdf" }));
    expect(flat(doc)).not.toContain("Make variations");
    expect(flat(doc)).not.toContain("Use in a post");
    expect(flat(doc)).toContain("Download");
  });

  it("a published picture with no public link gives its own reason, not 'publish the file'", () => {
    const html = flat(detail(file({ visibility: "published", publicUrl: undefined })));
    expect(html).toContain("This file has no public link yet.");
    expect(html).not.toContain("Publish the file in Drive");
  });

  it("a file Studio made says when, in the business's zone", () => {
    expect(flat(detail(file({ madeIn: "studio", createdAt: "2026-11-28T20:00:00.000Z" }), {}, { hoursTimeZone: null, businessTimeZone: "Asia/Kolkata" }))).toContain("Made Sun 29 Nov");
    expect(flat(detail(file()))).not.toContain("Made Sun");
  });

  it("dates it in the zone the business's own team-zone answer names, not the default", () => {
    // 05:00 UTC on 29 Nov is 10:30 on the 29th in Kolkata and 21:00 on the 28th in Los Angeles
    const made = file({ madeIn: "studio", createdAt: "2026-11-29T05:00:00.000Z" });
    expect(flat(detail(made, {}, { hoursTimeZone: null, businessTimeZone: "Asia/Kolkata" }))).toContain("Made Sun 29 Nov");
    expect(flat(detail(made))).not.toMatch(/Made (Sun|Sat|Mon|Tue|Wed|Thu|Fri)/); // ★no zone known: no day at all (never UTC, never the browser's zone)
    expect(flat(detail(made, {}, { hoursTimeZone: null, businessTimeZone: "America/Los_Angeles" }))).toContain("Made Sat 28 Nov");
  });

  it("says Published or Private in words", () => {
    expect(flat(detail(file()))).toContain("Published. Anyone with the address can open it.");
    const priv = flat(detail(file({ kind: "document", mimeType: "application/pdf", visibility: "private", publicUrl: undefined })));
    expect(priv).toContain("Private. Opens only with a link that expires.");
    expect(priv).toContain("Share link");
  });

  it("a private file's panel carries the share dialog line and each link's Opened by list (the real panel, cache pre-filled)", () => {
    const item = file({ kind: "document", mimeType: "application/pdf", visibility: "private", publicUrl: undefined });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(["drive-share-privacy"], { retentionDays: 90 });
    qc.setQueryData(["drive-share-links", item.id], [
      { id: "s1", expiresAt: "2026-11-10T12:00:00.000Z", hasPassword: true, openCount: 2, createdAt: "2026-11-03T12:00:00.000Z" },
      { id: "s2", expiresAt: "2026-11-01T12:00:00.000Z", revokedAt: "2026-11-02T12:00:00.000Z", hasPassword: false, openCount: 0, createdAt: "2026-10-30T12:00:00.000Z" },
    ]);
    qc.setQueryData(["drive-share-access", "s1"], { entries: [], retentionDays: 90, truncated: false });
    const html = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <FileDetail item={item} now={NOW} canEdit onPatch={async () => {}} onTrash={() => {}} trashing={false} onReplaced={() => {}} />
      </QueryClientProvider>,
    );
    const text = flat(html);
    expect(text).toContain("When someone opens this link, we keep their IP address and device for 90 days so you can spot a leak.");
    expect(text).toContain("Expires after");
    expect(text).toContain("Password (optional");
    expect(html.match(/data-testid="share-link-row"/g)).toHaveLength(2);
    // only a link that has been opened reads its history; the other says so without a request
    expect(html.match(/aria-label="Opened by"/g)).toHaveLength(1);
    expect(text).toContain("Not opened yet.");
    expect(text).toContain("opened 2 times");
    // only the live link can be revoked
    expect(html.match(/>Revoke</g)).toHaveLength(1);
    expect(text).toContain("Revoked");
  });

  it("a viewer, and a published file, get no share links panel", () => {
    expect(flat(detail(file({ kind: "document", mimeType: "application/pdf", visibility: "private", publicUrl: undefined }), { canEdit: false }))).not.toContain("Share links");
    const pub = flat(detail(file()));
    expect(pub).not.toContain("Share links");
    expect(pub).toContain("Copy link");
  });

  it("lets someone who may change the file edit name, description, alt text and tags, and move it to Trash", () => {
    const html = detail(file({ tags: ["gold tin"] }));
    for (const label of ["name", "description", "alt text"]) expect(html).toContain(`aria-label="Edit ${label}"`);
    expect(html).toContain('aria-label="Add a tag"');
    expect(html).toContain('aria-label="Remove tag gold tin"');
    expect(flat(html)).toContain("Move to Trash");
  });

  it("changes nothing for a viewer, and explains a shared file", () => {
    const html = detail(file({ shared: true, tags: ["gold tin"] }), { canEdit: false });
    expect(html).not.toContain('aria-label="Edit name"');
    expect(html).not.toContain('aria-label="Add a tag"');
    expect(html).not.toContain('aria-label="Remove tag');
    expect(flat(html)).not.toContain("Move to Trash");
    expect(flat(html)).toContain("Shared across your organisation. Only an admin can change it.");
  });

  it("while being named, shows the wait instead of an empty description", () => {
    const text = flat(detail(file({ describeState: "pending", createdAt: minutesAgo(1) })));
    expect(text).toContain("Studying your image…");
    expect(text).toContain("will appear here in a moment");
    expect(text).not.toContain("No description yet");
  });
});

const GB = 1024 ** 3;
const groups = (over: Partial<CleanupGroup>[] = []): CleanupGroup[] => {
  const base: CleanupGroup[] = [
    { kind: "duplicate_content_hash", count: 18, reclaimableBytes: 1.9 * GB, trashable: true },
    { kind: "orphan_generated", count: 15, reclaimableBytes: 0.3 * GB, trashable: true },
    { kind: "unused_90d", count: 9, reclaimableBytes: 0.9 * GB, trashable: true },
    { kind: "large_5mb_plus", count: 12, reclaimableBytes: 2.4 * GB, trashable: false },
  ];
  return base.map((g, i) => ({ ...g, ...(over[i] ?? {}) }));
};
const usage = (over: Partial<StorageUsage> = {}): StorageUsage => ({
  totalBytes: 34.2 * GB,
  softDeletedBytes: 0.6 * GB,
  fileCount: 1286,
  limitBytes: 50 * GB,
  limitGb: 50,
  gbUsed: 34.2,
  percentUsed: 68.4,
  source: "plan",
  pool: { planGb: 50, packGb: 0, overrideGb: null, holdings: [{ planKey: "suite", planName: "Suite", trial: false, gb: 50 }] },
  perBusiness: [],
  byKind: { video: { bytes: 21.6 * GB, fileCount: 88 }, image: { bytes: 9.8 * GB, fileCount: 914 }, document: { bytes: 2.1 * GB, fileCount: 284 }, font: { bytes: 0.7 * GB, fileCount: 4 } },
  paused: false,
  packs: [],
  canBuyPacks: true,
  catalog: [{ gb: 5, peaksPerMonth: 750 }, { gb: 10, peaksPerMonth: 1500 }, { gb: 25, peaksPerMonth: 3750 }],
  ...over,
});
const all = ["duplicate_content_hash", "orphan_generated", "unused_90d"] as const;
const panel = (g: CleanupGroup[], chosen: readonly string[], over: Partial<Parameters<typeof CleanupPanel>[0]> = {}) =>
  renderToStaticMarkup(<CleanupPanel groups={g} capped={false} chosen={new Set(chosen as never)} canEdit moving={false} result={null} usage={usage()} onToggle={() => {}} {...over} />);

describe("Clean up", () => {
  it("totals only what is chosen and can be moved, in Trash words, never delete", () => {
    const text = flat(panel(groups(), all));
    expect(text).toContain("You can free 3.1 GB");
    expect(text).toContain("42 files nobody is using");
    expect(text).not.toMatch(/delet/i);
    expect(text).toContain("Files in use, or ever published, are never listed.");
    expect(text).toContain("Trash for 30 days");
    // unchecking a group takes it out of the total; the big files add nothing even if chosen
    expect(flat(panel(groups(), ["orphan_generated"]))).toContain("You can free 0.3 GB");
    expect(flat(panel(groups(), [...all, "large_5mb_plus"]))).toContain("You can free 3.1 GB");
  });

  it("names each group as the design does, with its size, and the previews group is not called AI drafts", () => {
    const html = panel(groups(), all);
    const text = flat(html);
    for (const t of ["Exact copies", "Studio previews nobody picked", "Not used for 90 days", "1.9 GB", "Hearted ones are not here."]) expect(text).toContain(t);
    expect(text).not.toContain("AI drafts");
    expect(html.match(/role="checkbox"/g)).toHaveLength(3);
  });

  it("each group offers its files only when asked: a button now, no file list and no request until it is pressed", () => {
    const html = panel(groups(), all, { onToggleFile: () => {} });
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(3);
    expect(flat(html)).toContain("See files");
    expect(html).not.toContain('role="region"');
    // without the handler (the old callers) nothing new is drawn
    expect(panel(groups(), all)).not.toContain("See files");
  });

  it("says how many copies are held because the file they copy is in the Trash, also when nothing else is left", () => {
    const g = groups([{ held: 3 }]);
    expect(flat(panel(g, all))).toContain("3 copies are held because the file they copy is in the Trash.");
    expect(flat(panel(groups([{ held: 1 }]), all))).toContain("1 copy is held because the file it copies is in the Trash.");
    expect(flat(panel(groups(), all))).not.toContain("held because");
    const empty = groups([{ count: 0, reclaimableBytes: 0, held: 2 }, { count: 0, reclaimableBytes: 0 }, { count: 0, reclaimableBytes: 0 }, { count: 0 }]);
    const text = flat(panel(empty, all));
    expect(text).toContain("Nothing to tidy up");
    expect(text).toContain("2 copies are held");
  });

  it("shows how many files of a group are chosen once some are turned off, and counts them out of the total", () => {
    const off = new Map([["f1", { kind: "duplicate_content_hash" as const, bytes: 0.4 * GB }], ["f2", { kind: "duplicate_content_hash" as const, bytes: 0.1 * GB }]]);
    const text = flat(panel(groups(), all, { unticked: off, onToggleFile: () => {} }));
    expect(text).toContain("16 files of 18 chosen");
    expect(text).toContain("40 files nobody is using");
    expect(text).toContain("You can free 2.6 GB");
  });

  it("the big files are a tip that moves nothing: no box, no count in the total, a link to Files with the biggest first", () => {
    const html = panel(groups(), all);
    const text = flat(html);
    expect(text).toContain("Big files worth making smaller");
    expect(text).toContain("only a tip");
    expect(text).toContain("12 files over 5 MB");
    expect(text).toContain("could save about 2.4 GB");
    expect(text).toContain("We never remove these for you.");
    expect(html).toContain('href="/dashboard/drive?sort=largest"');
    expect(html).not.toContain('aria-label="Big files worth making smaller" role="checkbox"');
  });

  it("says what the storage will be afterwards, and links to Storage", () => {
    const html = panel(groups(), all);
    const text = flat(html);
    expect(text).toContain("After this clean up");
    expect(text).toContain("31.1 GB of 50.0 GB");
    expect(text).toContain("Now 34.2 GB. Enough room that you don't need to add space.");
    expect(html).toContain('href="/dashboard/drive?tab=storage"');
    // no storage figures: the rest of the page still draws, and says so
    expect(flat(panel(groups(), all, { usage: null }))).toContain("Your storage figures are not available right now.");
  });

  it("a result stays on the page after moving, with the way to Trash; a partial move says what was left", () => {
    const done = panel(groups(), all, { result: { kind: "done", text: "42 files moved to Trash. 3.1 GB freed." } });
    expect(flat(done)).toContain("42 files moved to Trash. 3.1 GB freed.");
    expect(done).toContain('href="/dashboard/drive?tab=trash"');
    const part = flat(panel(groups(), all, { result: { kind: "partial", text: "40 files moved. 2 were left because they are in use now." } }));
    expect(part).toContain("2 were left because they are in use now.");
    const failed = panel(groups(), all, { result: { kind: "error", text: "Nothing was moved. Something went wrong on our side." } });
    expect(failed).toContain('role="alert"');
    expect(failed).not.toContain("Open Trash");
  });

  it("nothing to tidy up says so with a way back; it never offers a move", () => {
    const empty = groups().map((g) => ({ ...g, count: 0, reclaimableBytes: 0 }));
    const html = panel(empty, []);
    expect(flat(html)).toContain("Nothing to tidy up");
    expect(flat(html)).toContain("We look again every week");
    expect(html).toContain('href="/dashboard/drive"');
    expect(flat(html)).not.toContain("to Trash");
  });

  it("a viewer can look but not tick, and is told to ask an editor", () => {
    const html = panel(groups(), all, { canEdit: false });
    expect(flat(html)).toContain("You can look, not move files. Ask an editor to clean up.");
    expect(html).toMatch(/role="checkbox"[^>]*disabled/);
  });

  it("says when there is more than one go can move", () => {
    expect(flat(panel(groups(), all, { capped: true }))).toContain("There is more than one go can move. Move these first, then look again.");
  });
});

describe("Trash", () => {
  const DAY = 86_400_000;
  const trashed = (days: number, over: Partial<MediaItem> = {}) => file({ id: `t${days}${over.name ?? ""}`, name: `File ${days}.jpg`, sizeBytes: 5_452_595, deletedAt: minutesAgo(60), hardDeleteAfter: new Date(NOW.getTime() + days * DAY - 3_600_000).toISOString(), ...over });
  const list = (items: MediaItem[], over: Partial<Parameters<typeof TrashList>[0]> = {}) =>
    renderToStaticMarkup(<TrashList items={items} now={NOW} canRestore={() => true} restoringId={null} failures={{}} onRestore={() => {}} {...over} />);

  it("puts the files leaving within three days first, in their own group, and the rest under Everything else", () => {
    const html = list([trashed(0, { name: "Last.jpg" }), trashed(2, { name: "Two.jpg" }), trashed(3, { name: "Three.jpg" }), trashed(19, { name: "Reel.mp4" })]);
    const text = flat(html);
    expect(text).toContain("Going soon");
    expect(text).toContain("3 files leave within 3 days");
    expect(text).toContain("Everything else");
    expect(text.indexOf("Going soon")).toBeLessThan(text.indexOf("Last.jpg"));
    expect(text.indexOf("Three.jpg")).toBeLessThan(text.indexOf("Everything else"));
    expect(text.indexOf("Everything else")).toBeLessThan(text.indexOf("Reel.mp4"));
  });

  it("says Last day, then days left, and the kind and size; the button is Bring back", () => {
    const text = flat(list([trashed(0), trashed(2), trashed(1, { name: "One.jpg" }), trashed(24, { name: "Far.jpg" })]));
    expect(text).toContain("Last day");
    expect(text).toContain("2 days left");
    expect(text).toContain("1 day left");
    expect(text).toContain("24 days left");
    expect(text).toContain("Image · 5.2 MB");
    expect(text).toContain("Bring back");
    expect(text).not.toContain("Restore");
  });

  it("no one-group page: with nothing leaving soon there is no Going soon", () => {
    const text = flat(list([trashed(10), trashed(20, { name: "B.jpg" })]));
    expect(text).not.toContain("Going soon");
    expect(text).toContain("In Trash");
  });

  it("a shared file is not offered to someone who cannot bring it back, and the page says an admin can", () => {
    const html = list([trashed(10, { shared: true, name: "Diwali banner.png" })], { canRestore: () => false });
    expect(html).not.toContain("Bring back");
    expect(flat(html)).toContain("shared with your other businesses");
    expect(flat(html)).toContain("An admin can bring it back");
  });

  it("each refused file says why and what to do, under that file", () => {
    const item = trashed(10, { name: "Hamper reel.mp4", kind: "video", sizeBytes: 210 * 1024 ** 2 });
    const space = list([item], { failures: { [item.id]: { kind: "space", needBytes: 210 * 1024 ** 2, text: "Not enough space to bring this back. It needs 210 MB more." } } });
    expect(flat(space)).toContain("Not enough space to bring this back. It needs 210 MB more.");
    expect(space).toContain('href="/dashboard/drive?tab=storage"');
    expect(space).toContain('role="alert"');
    const version = list([item], { failures: { [item.id]: { kind: "version", text: "This is an earlier version of another file. Bring it back from that file's history." } } });
    expect(flat(version)).toContain("earlier version of another file");
    expect(version).toContain("Open Files");
  });
});

const storage = (u: StorageUsage, over: Partial<Parameters<typeof StoragePanel>[0]> = {}) =>
  renderToStaticMarkup(<StoragePanel usage={u} cleanup={{ count: 42, bytes: 3.1 * GB }} balance={18_420} noPlan={false} canEdit picked={null} onPick={() => {}} onAdd={() => {}} onRemove={() => {}} problem={null} {...over} />);

describe("Storage", () => {
  it("answers 'do I need more?': what is left, in photos and videos, and that more is not needed yet", () => {
    const text = flat(storage(usage()));
    expect(text).toContain("You have 15.8 GB left");
    expect(text).toContain("34.2 GB of 50.0 GB used");
    expect(text).toMatch(/Room for about [\d,]+ more photos or [\d,]+ more videos your usual size\./);
    expect(text).toContain("You don't need more space yet.");
    for (const t of ["Videos", "Images", "Documents and fonts"]) expect(text).toContain(t);
  });

  it("offers the free way first: Clean up, with what it can free", () => {
    const html = storage(usage());
    expect(flat(html)).toContain("Free up space first");
    expect(flat(html)).toContain("Clean up can free 3.1 GB: 42 files nobody is using.");
    expect(html).toContain('href="/dashboard/drive?tab=cleanup"');
    expect(flat(storage(usage(), { cleanup: { count: 0, bytes: 0 } }))).not.toContain("Free up space first");
  });

  it("you choose the size before you press: no price button until one is picked, and the price is in Peaks on the button", () => {
    expect(flat(storage(usage()))).toContain("Choose a size to see what it costs.");
    expect(storage(usage())).not.toContain("Add 5 GB");
    const html = storage(usage(), { picked: 10 });
    const text = flat(html);
    expect(text).toContain("10 GB more · 60 GB in all · 1,500 Peaks a month");
    expect(text).toContain("Add 10 GB · 1,500 Peaks a month");
    expect(text).not.toMatch(/[$₹£€]/);
    expect(html).toContain('role="radiogroup"');
    expect(html.match(/role="radio"/g)).toHaveLength(3);
  });

  it("too few Peaks: it says what is needed and that nothing was charged, and offers no buy button", () => {
    const html = storage(usage(), { picked: 10, balance: 900 });
    expect(flat(html)).toContain("You need 600 more Peaks. Nothing was charged.");
    expect(html).toContain('href="/dashboard/peaks"');
    expect(flat(html)).not.toContain("Add 10 GB · 1,500");
  });

  it("lists the space added, with its renewal date and Remove…, and a removed one says how long it stays", () => {
    const packs = [
      { id: "p1", gb: 10, peaksPerMonth: 1500, boughtAt: "2026-12-02T00:00:00Z", nextChargeAt: "2027-01-02T00:00:00Z", cancelAtPeriodEnd: false, paused: false },
      { id: "p2", gb: 5, peaksPerMonth: 750, boughtAt: "2026-11-19T00:00:00Z", nextChargeAt: "2026-12-19T00:00:00Z", cancelAtPeriodEnd: true, paused: false },
    ];
    const html = storage(usage({ packs }));
    const text = flat(html);
    expect(text).toContain("Space you added");
    expect(text).toContain("1,500 Peaks a month · renews on January 2, 2027");
    expect(text).toContain("Removed. You keep it until December 19, 2026.");
    expect(html).toContain('aria-label="Remove 10 GB"');
    expect(html).not.toContain('aria-label="Remove 5 GB"');
  });

  it("a pack that could not renew says the added space is paused and sends to Peaks", () => {
    const packs = [{ id: "p1", gb: 10, peaksPerMonth: 1500, boughtAt: "2026-12-02T00:00:00Z", nextChargeAt: "2027-01-02T00:00:00Z", cancelAtPeriodEnd: false, paused: true }];
    const html = storage(usage({ paused: true, packs }));
    expect(flat(html)).toContain("Added space is paused: not enough Peaks to renew. New uploads are stopped; your files stay online.");
    expect(html).toContain('href="/dashboard/peaks"');
  });

  it("almost full is said with the Free up space way out", () => {
    const html = storage(usage({ totalBytes: 46.8 * GB, gbUsed: 46.8, percentUsed: 93.6 }));
    expect(flat(html)).toContain("Almost full: 46.8 GB of 50.0 GB. New uploads stop at the limit. Your files stay online.");
    expect(flat(html)).toContain("You are close to the limit.");
    expect(html).toContain("Free up space");
  });

  it("no limit: shows what is used and hides Add space", () => {
    const html = storage(usage({ limitBytes: null, limitGb: null, percentUsed: null, source: "unbounded" }));
    expect(flat(html)).toContain("No limit on your account.");
    expect(html).not.toContain('aria-label="Add space"');
  });

  it("a viewer can look, not add, and sees no Remove", () => {
    const packs = [{ id: "p1", gb: 10, peaksPerMonth: 1500, boughtAt: "2026-12-02T00:00:00Z", nextChargeAt: "2027-01-02T00:00:00Z", cancelAtPeriodEnd: false, paused: false }];
    const html = storage(usage({ packs }), { canEdit: false });
    expect(flat(html)).toContain("You can look, not add space. Ask an editor, admin or the owner.");
    expect(html).not.toContain("Remove 10 GB");
  });

  it("a refused add shows its sentence, and a Drive from before the breakdown still draws", () => {
    expect(storage(usage(), { problem: "We could not confirm whether that went through." })).toContain('role="alert"');
    const html = storage(usage({ byKind: undefined }));
    expect(flat(html)).toContain("You have 15.8 GB left");
    expect(html).not.toContain("NaN");
  });

  it("an empty Drive does not divide by zero", () => {
    const html = storage(usage({ totalBytes: 0, gbUsed: 0, percentUsed: 0 }));
    expect(html).not.toContain("NaN");
    expect(html).not.toContain('aria-label="Storage by kind of file"');
  });
});

const row = (over: Partial<UploadRow> = {}): UploadRow => ({ id: "u1", filename: "IMG_4471.jpg", sizeBytes: 1000, kind: "image", status: "uploading", progress: 0.62, ...over });
const tray = (rows: UploadRow[], described = new Map<string, never>()) =>
  renderToStaticMarkup(<UploadTray rows={rows} described={described} onClose={() => {}} onRetry={() => {}} onCancel={() => {}} onClear={() => {}} />);

describe("the upload tray", () => {
  it("says it carries on when closed, and shows per-file progress", () => {
    const html = tray([row(), row({ id: "u2", filename: "clip.mp4", kind: "video", progress: 0.1 })]);
    const text = flat(html);
    expect(text).toContain("Uploading 2 files");
    expect(text).toContain("Close this any time. Uploads carry on, and resume if your connection drops.");
    expect(text).toContain("Uploading, 62%");
    expect(text).toContain("Uploading, 10%");
    expect(html).toContain('style="width:62%"');
  });

  it("after the upload it says what Peakhour is doing, then the name Peakhour gave it", () => {
    const landed = row({ status: "done", progress: 1, mediaId: "m1", name: "IMG_4471" });
    expect(flat(tray([landed]))).toContain("Studying your image…");
    expect(flat(tray([row({ ...landed, kind: "video" })]))).toContain("Watching your video…");
    expect(flat(tray([row({ ...landed, kind: "document" })]))).toContain("Reading your document…");
    const named = flat(tray([landed], new Map([["m1", { describeState: "described", name: "Red tin with cardamom pods" } as never]])));
    expect(named).toContain("Red tin with cardamom pods");
    expect(named).toContain("Was IMG_4471.jpg");
    expect(named).toContain("Named and sorted");
  });

  it("a file the describer will not read just says Added to Drive", () => {
    const landed = row({ status: "done", progress: 1, mediaId: "m1", kind: "other" });
    expect(flat(tray([landed]))).toContain("Added to Drive");
    expect(flat(tray([row({ ...landed, kind: "image" })], new Map([["m1", { describeState: "not_described", name: "x" } as never]])))).toContain("Added to Drive");
  });

  it("says Already in Drive for a duplicate, and that it will not be stored twice", () => {
    const text = flat(tray([row({ status: "duplicate", progress: 1, mediaId: "m1", name: "Blue tin on a wooden table", filename: "blue tin copy.jpg" })]));
    expect(text).toContain("Already in Drive");
    expect(text).toContain("will not be stored twice");
    expect(flat(tray([row()]))).not.toContain("stored twice");
  });

  it("a stopped file says why and offers Try again; a full Drive also offers Add space", () => {
    const failed = row({ status: "failed", error: "Your Drive is full. Add space or clear some files, then try again.", quotaFull: true, final: false });
    const html = tray([failed]);
    expect(flat(html)).toContain("Your Drive is full.");
    expect(flat(html)).toContain("Try again");
    expect(flat(html)).toContain("Add space");
    expect(html).toContain('role="alert"');
  });

  it("a file that is refused for good (wrong type, too big) offers no Try again", () => {
    const text = flat(tray([row({ status: "failed", error: "This video is too large; the limit is 512 MB.", final: true })]));
    expect(text).toContain("too large");
    expect(text).not.toContain("Try again");
  });

  it("only a file still going up has a Stop button", () => {
    expect(tray([row()])).toContain('aria-label="Stop uploading IMG_4471.jpg"');
    expect(tray([row({ status: "done", progress: 1 })])).not.toContain("Stop uploading");
  });
});

describe("Settings: Don't send private files to AI", () => {
  const view = (over: Partial<Parameters<typeof DrivePrivacyView>[0]> = {}) => renderToStaticMarkup(<DrivePrivacyView on={false} canChange busy={false} error={null} onChange={() => {}} {...over} />);

  it("says what each state means", () => {
    expect(flat(view({ on: false }))).toContain("A private file may be sent to one AI provider to name and describe it.");
    expect(flat(view({ on: true }))).toContain("No private file is read by AI. Published files are still named and described.");
    expect(view({ on: true })).toContain('aria-checked="true"');
    expect(view({ on: false })).toContain('aria-checked="false"');
  });

  it("an admin can change it; anyone else is told only an admin can", () => {
    expect(view()).not.toMatch(/<button[^>]*role="switch"[^>]*\sdisabled=""/);
    const locked = view({ canChange: false });
    expect(locked).toMatch(/<button[^>]*role="switch"[^>]*\sdisabled=""/);
    expect(flat(locked)).toContain("Only an admin can change this.");
  });

  it("a refused save is said in words, beside the switch", () => {
    expect(flat(view({ error: "This setting is not available yet. Try again later." }))).toContain("not available yet");
    expect(view({ error: "x" })).toContain('role="alert"');
  });
});

describe("what the list query is doing (react-query v5)", () => {
  it("a paused first fetch is OFFLINE, not loading and not an error", () => {
    expect(listState({ isPending: true, isError: false, fetchStatus: "paused" })).toBe("offline");
  });
  it("a first fetch in flight is loading; a refetch after an error with no data is loading again, not a stale error", () => {
    expect(listState({ isPending: true, isError: false, fetchStatus: "fetching" })).toBe("loading");
  });
  it("an error is an error, and data is ready", () => {
    expect(listState({ isPending: false, isError: true, fetchStatus: "idle" })).toBe("error");
    expect(listState({ isPending: false, isError: false, fetchStatus: "idle" })).toBe("ready");
  });
});

describe("Trash search keeps the page mounted", () => {
  it("keeps the last answer while a new search loads, so the search box is never swapped for a loading state", async () => {
    const { keepPreviousData } = await import("@tanstack/react-query");
    const { trashQueryOptions } = await import("./trash-view");
    expect(trashQueryOptions("lamp").placeholderData).toBe(keepPreviousData);
    expect(trashQueryOptions("lamp").queryKey).toEqual(["drive", "trash", "lamp"]);
    expect(trashQueryOptions("").queryKey).not.toEqual(trashQueryOptions("lamp").queryKey);
  });
});
