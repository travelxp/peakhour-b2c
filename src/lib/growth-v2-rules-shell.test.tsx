// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz1" } }) }));

import { useGrowthV2RulesForShell } from "@/lib/growth-v2-rules-shell";
import { useGrowthV2Rules } from "@/lib/api/growth-v2";

function Both() {
  useGrowthV2RulesForShell();
  useGrowthV2Rules();
  return null;
}

describe("useGrowthV2RulesForShell", () => {
  it("shares the Rules screen's cache entry (same query key, retry off)", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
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
    expect(queries[0].options.retry).toBe(false);
    await act(async () => root.unmount());
  });
});
