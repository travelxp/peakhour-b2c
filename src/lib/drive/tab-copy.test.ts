import { describe, expect, it } from "vitest";
import { afterCleanup, almostFullLine, cleanupRow, gbShort, moveButtonText, movedLine, notEnoughPeaks, peaksNear5, removeConfirm, restoreFailure, roomLeft, roomLine, roundCount, trashLeft, trashSummaryLine } from "./tab-copy";

const GB = 1024 ** 3;
const now = new Date("2026-12-20T00:00:00Z");

describe("Drive tab words", () => {
  it("Peaks go to the nearest 5 and a small group is never 0.0 GB", () => {
    expect(peaksNear5(47)).toBe("45");
    expect(peaksNear5(1503)).toBe("1,505");
    expect(gbShort(3.14 * GB)).toBe("3.1 GB");
    expect(gbShort(2 * 1024 * 1024)).not.toBe("0.0 GB");
  });

  it("a Clean up row says copies in the singular and plural", () => {
    expect(cleanupRow("duplicate_content_hash", 1).why).toContain("is a copy");
    expect(cleanupRow("duplicate_content_hash", 4).why).toContain("are copies");
    expect(cleanupRow("unused_90d", 2).title).toBe("Not used for 90 days");
  });

  it("the move result tells done, partial and none apart, and never calls an unmoved file 'in use'", () => {
    expect(movedLine({ deletedCount: 3, freedBytes: GB, blocked: 0, remaining: 0 }).kind).toBe("done");
    const inUse = movedLine({ deletedCount: 2, freedBytes: GB, blocked: 1, remaining: 1 });
    expect(inUse.kind).toBe("partial");
    expect(inUse.text).toContain("1 file was left because it is in use now");
    expect(inUse.text).not.toContain("still to move");
    expect(movedLine({ deletedCount: 0, freedBytes: 0, blocked: 3, remaining: 3 }).kind).toBe("none");
    const big = movedLine({ deletedCount: 1000, freedBytes: GB, blocked: 0, remaining: 1400 });
    expect(big.text).toContain("1,400 files are still to move");
    expect(big.text).toContain("Press the button again");
    expect(big.text).not.toContain("in use");
  });

  it("one press moves at most 1,000, and the button says so", () => {
    expect(moveButtonText(40)).toBe("Move 40 files to Trash");
    expect(moveButtonText(1)).toBe("Move 1 file to Trash");
    expect(moveButtonText(2400)).toBe("Move 1,000 of 2,400 files now");
  });

  it("after a clean up, a full account still says to add space and a roomy one does not", () => {
    const u = { totalBytes: 50 * GB, limitBytes: 50 * GB, limitGb: 50, gbUsed: 50 };
    expect(afterCleanup(u, 1 * GB)!.line).toContain("close to the limit");
    expect(afterCleanup(u, 0)!.line).toContain("Still full");
    expect(afterCleanup(u, 30 * GB)!.line).toContain("Enough room");
    expect(afterCleanup({ ...u, limitBytes: null as unknown as number }, 1)).toBeNull();
  });

  it("Trash: going soon is three days or fewer, and a missing date says nothing", () => {
    expect(trashLeft({ hardDeleteAfter: "2026-12-22T00:00:00Z" }, now)).toMatchObject({ soon: true });
    expect(trashLeft({ hardDeleteAfter: "2027-01-10T00:00:00Z" }, now).soon).toBe(false);
    expect(trashLeft({ hardDeleteAfter: undefined }, now).text).toBe("");
  });

  it("the Trash summary names the count and the size", () => {
    expect(trashSummaryLine(0, 0)).toMatch(/^0 files\./);
    expect(trashSummaryLine(5, GB)).toContain("5 files, 1.0 GB");
  });

  it("each restore refusal has its own words, and space names how much more", () => {
    expect(restoreFailure({ status: 402, details: { overByBytes: 5 * 1024 * 1024 } })).toMatchObject({ kind: "space", needBytes: 5 * 1024 * 1024 });
    expect(restoreFailure({ status: 402 })).toMatchObject({ kind: "space", needBytes: null });
    expect(restoreFailure({ status: 409 }).kind).toBe("version");
    expect(restoreFailure({ status: 410 }).kind).toBe("gone");
    expect(restoreFailure({ status: 403 }).kind).toBe("shared");
    expect(restoreFailure(new Error("x")).kind).toBe("other");
  });

  it("Storage: room is read from this business's own average, rounded the way people say it", () => {
    expect(roundCount(1437)).toBe(1400);
    expect(roundCount(137)).toBe(130);
    const u = { limitBytes: 10 * GB, totalBytes: 5 * GB, byKind: { image: { bytes: GB, fileCount: 1000 } } } as never;
    expect(roomLeft(u)!.photos).toBe(5000);
    expect(roomLeft({ limitBytes: null, totalBytes: 1, byKind: {} } as never)).toBeNull();
    expect(roomLine({ limitBytes: null, totalBytes: 1, byKind: {}, percentUsed: 0, paused: false } as never)).toContain("no limit");
  });

  it("almost full shows from 80 percent, full at 100, and not while paused", () => {
    const base = { limitBytes: 10 * GB, percentUsed: 0, paused: false };
    expect(almostFullLine({ ...base, totalBytes: 7 * GB })).toBeNull();
    expect(almostFullLine({ ...base, totalBytes: 8.5 * GB })).toContain("Almost full");
    expect(almostFullLine({ ...base, totalBytes: 10 * GB })).toContain("Full:");
    expect(almostFullLine({ ...base, totalBytes: 10 * GB, paused: true })).toBeNull();
  });
});

describe("Storage words, round 2", () => {
  it("says the exact shortfall, never a rounded balance", () => {
    expect(notEnoughPeaks({ peaksPerMonth: 1500 }, 1496)).toBe("You need 4 more Peaks. Nothing was charged.");
    expect(notEnoughPeaks({ peaksPerMonth: 1500 }, 1499)).toBe("You need 1 more Peak. Nothing was charged.");
  });

  it("removing a paused pack says it ends now", () => {
    const base = { gb: 50, peaksPerMonth: 1500, nextChargeAt: "2027-01-20T00:00:00Z", cancelAtPeriodEnd: false } as never;
    expect(removeConfirm({ ...(base as object), paused: true } as never).what).toContain("Cancelling ends it now, so its space goes at once");
    expect(removeConfirm({ ...(base as object), paused: false } as never).what).toContain("You keep it until");
  });

  it("a limit of 0 is full, not no limit", () => {
    const u = { totalBytes: 5 * GB, limitBytes: 0, limitGb: 0, gbUsed: 5 };
    expect(afterCleanup(u, 1 * GB)).toMatchObject({ pct: 100 });
    expect(afterCleanup({ ...u, limitBytes: null as unknown as number }, 1)).toBeNull();
  });
});
