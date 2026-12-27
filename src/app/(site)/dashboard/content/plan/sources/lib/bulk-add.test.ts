import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";

const h = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("../api", () => ({ createSource: h.create }));
const { bulkAdd, outcomeWords } = await import("./bulk-add");

const input = (i: number) => ({ type: "website" as const, identifier: `https://s${i}.example`, displayName: `S${i}` });
const err = (status: number, msg = "x") => new ApiError("E", msg, status);

describe("bulkAdd", () => {
  it("★counts added, already on the list (409) and failed apart, and keeps each failure with its reason so it can be tried again", async () => {
    h.create.mockReset();
    h.create.mockResolvedValueOnce({ _id: "1" }).mockRejectedValueOnce(err(409)).mockRejectedValueOnce(err(500, "boom")).mockRejectedValueOnce(new Error("net"));
    const progress: number[] = [];
    const o = await bulkAdd([input(1), input(2), input(3), input(4)], (d) => progress.push(d), 2);
    expect(o).toMatchObject({ added: 1, already: 1, notInPlan: false });
    expect(o.failed.map((f) => [f.input.identifier, f.message])).toEqual([["https://s3.example", "boom"], ["https://s4.example", "Couldn't be added."]]);
    expect(progress).toEqual([2, 4]);
  });

  it("★a 402 (the plan changed) stops the rest and lists them as failed, so nothing is lost", async () => {
    h.create.mockReset();
    h.create.mockRejectedValue(err(402));
    const o = await bulkAdd([input(1), input(2), input(3)], undefined, 1);
    expect(o.notInPlan).toBe(true);
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(o.failed).toHaveLength(3);
  });
});

describe("outcomeWords", () => {
  it("reads as the banner does", () => {
    expect(outcomeWords({ added: 15, already: 2, failed: [{ input: input(9), message: "x" }], notInPlan: false })).toEqual({ lead: "15 added, 2 were already on your list, 1 failed:", rest: "https://s9.example could not be added." });
    expect(outcomeWords({ added: 1, already: 1, failed: [], notInPlan: false })).toEqual({ lead: "1 added, 1 was already on your list", rest: "" });
    expect(outcomeWords({ added: 0, already: 0, failed: [], notInPlan: false }).lead).toBe("Nothing to add");
    expect(outcomeWords({ added: 0, already: 0, failed: [input(1), input(2)].map((i) => ({ input: i, message: "x" })), notInPlan: false }).rest).toBe("https://s1.example and 1 more could not be added.");
  });
});
