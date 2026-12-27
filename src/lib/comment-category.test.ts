import { describe, expect, it } from "vitest";
import { categoryOf } from "./comment-category";

describe("categoryOf", () => {
  it.each([
    "How much is the corporate gift box?",
    "Do you do gift boxes for 200 staff?",
    "Can I order 50 of these?",
    "Is it available in Kochi? DM me the price",
    "Where can I buy this",
  ])("calls %j a buying question", (text) => {
    expect(categoryOf(text)).toBe("buying");
  });
  it.each([
    "My hamper came with a cracked pickle jar",
    "Still not received my order, want a refund",
    "Worst delivery ever",
    "I am disappointed with the quality",
  ])("calls %j a complaint", (text) => {
    expect(categoryOf(text)).toBe("complaint");
  });
  it("leaves praise, thanks and questions about the post unlabelled", () => {
    for (const text of ["Loved this. Which estate is the cardamom from?", "Congratulations on five years, team!", "Great photo", "", "   "]) expect(categoryOf(text)).toBeNull();
  });
  it("a complaint outranks a buying phrase in the same comment", () => {
    expect(categoryOf("How much is the refund? My jar was broken")).toBe("complaint");
  });
  it("X's own negative sentiment makes a mention a complaint whatever the words", () => {
    expect(categoryOf("lovely", "negative")).toBe("complaint");
    expect(categoryOf("lovely", "positive")).toBeNull();
    expect(categoryOf("how much?", "neutral")).toBe("buying");
  });
  it("does not read a word inside another word", () => {
    expect(categoryOf("The pricey-looking packaging is lovely")).toBeNull();
    expect(categoryOf("unbroken tradition")).toBeNull();
  });
});
