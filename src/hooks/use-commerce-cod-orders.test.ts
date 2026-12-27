import { describe, expect, it, vi } from "vitest";
import { keepPreviousData } from "@tanstack/react-query";

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({}) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({}) }));
const { COD_ORDERS_PAGE_OPTIONS } = await import("./use-commerce-cod-orders");

describe("the Orders page query", () => {
  it("keeps the previous window's page on screen while the next loads, so a window change redraws the tiles only", () => {
    expect(COD_ORDERS_PAGE_OPTIONS.placeholderData).toBe(keepPreviousData);
  });
});
