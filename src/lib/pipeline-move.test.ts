import { describe, it, expect } from "vitest";
import { pipelineMove, OUT_OF_APPROVED_MESSAGE } from "./pipeline-move";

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
});
