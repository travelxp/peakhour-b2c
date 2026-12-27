import { describe, it, expect } from "vitest";
import { pipelineMove, OUT_OF_APPROVED_MESSAGE, SCHEDULED_TO_APPROVED_MESSAGE, NOT_SUBMITTER_MESSAGE } from "./pipeline-move";

describe("pipelineMove: a drag never skips submit-review or approve", () => {
  it("a drop into Review submits for review", () => {
    expect(pipelineMove("i1", "writing", "review")).toEqual({ kind: "call", method: "post", path: "/v1/content/ideas/i1/submit-review" });
  });
  it("a drop into Approved approves", () => {
    expect(pipelineMove("i1", "review", "approved")).toEqual({ kind: "call", method: "post", path: "/v1/content/ideas/i1/approve" });
  });
  it("a card cannot be dragged out of Approved (refused before any call)", () => {
    for (const to of ["scheduled", "writing"]) expect(pipelineMove("i1", "approved", to)).toEqual({ kind: "refused", message: OUT_OF_APPROVED_MESSAGE });
  });
  it("archiving and every other move is the plain status change", () => {
    expect(pipelineMove("i1", "review", "archived")).toEqual({ kind: "call", method: "patch", path: "/v1/content/ideas/i1/status", body: { status: "archived" } });
    expect(pipelineMove("i1", "approved", "archived")).toMatchObject({ kind: "call", method: "patch" });
    expect(pipelineMove("i1", "brainstorm", "planned")).toEqual({ kind: "call", method: "patch", path: "/v1/content/ideas/i1/status", body: { status: "planned" } });
    expect(pipelineMove("i1", "review", "writing")).toMatchObject({ kind: "call", method: "patch" });
  });
  it("a scheduled item cannot be dragged back to Approved (refused before any call)", () => {
    expect(pipelineMove("i1", "scheduled", "approved")).toEqual({ kind: "refused", message: SCHEDULED_TO_APPROVED_MESSAGE });
  });
  it("only the submitter takes a card back from Review; anyone else is told to use Request changes, with no call", () => {
    expect(pipelineMove("i1", "review", "writing", { me: "u1", submittedById: "u1" })).toMatchObject({ kind: "call", method: "patch", body: { status: "writing" } });
    expect(pipelineMove("i1", "review", "writing", { me: "u2", submittedById: "u1" })).toEqual({ kind: "refused", message: NOT_SUBMITTER_MESSAGE });
  });
  it("when the board does not know who submitted it, the api decides (a plain status call)", () => {
    expect(pipelineMove("i1", "review", "writing")).toMatchObject({ kind: "call", method: "patch" });
    expect(pipelineMove("i1", "review", "writing", { me: "u2" })).toMatchObject({ kind: "call", method: "patch" });
  });
});
