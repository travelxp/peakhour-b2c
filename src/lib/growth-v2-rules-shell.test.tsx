// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz1" } }) }));
const loadRules = vi.fn(async () => ({ preview: false, data: { rules: [] } }) as never);
vi.mock("@/lib/api/growth-v2", async (orig) => ({ ...(await orig<typeof import("@/lib/api/growth-v2")>()), loadGrowthV2Rules: () => loadRules() }));

import { ApiError } from "@/lib/api";
import { growthV2RulesRetry } from "@/lib/growth-v2-rules-options";
import { useGrowthV2RulesForShell } from "@/lib/growth-v2-rules-shell";
import { useGrowthV2Rules } from "@/lib/api/growth-v2";

function Both() {
  useGrowthV2RulesForShell();
  useGrowthV2Rules();
  return null;
}

describe("useGrowthV2RulesForShell", () => {
  it("shares the Rules screen's cache entry (same query key, retry off)", async () => {
    const qc = new QueryClient();
    const root = createRoot(document.createElement("div"));
    await act(async () => {
      root.render(
        <QueryClientProvider client={qc}>
          <Both />
        </QueryClientProvider>,
      );
    });
    const queries = qc.getQueryCache().getAll();
    expect(queries).toHaveLength(1);
    expect(queries[0].queryKey).toEqual(["growth-v2", "biz1", "rules"]);
    expect(queries[0].options.retry).toBe(growthV2RulesRetry);
    expect(loadRules).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  it("retries a failed chunk load, never an api answer", () => {
    expect(growthV2RulesRetry(0, new Error("ChunkLoadError"))).toBe(true);
    expect(growthV2RulesRetry(2, new Error("ChunkLoadError"))).toBe(false);
    expect(growthV2RulesRetry(0, new ApiError("FORBIDDEN", "no growth", 403))).toBe(false);
  });
});
