import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  contentHubCatalogQuery,
  contentHubIntegrationsQuery,
  inboxReviewsQuery,
  integrationsListQuery,
  pipelineIdeasQuery,
  planIdeasQuery,
} from "./nav-queries";
import { growthV2HomeQuery } from "./api/growth-v2";
import { commerceStoresQuery } from "@/hooks/use-commerce-stores";
import { jobsListQuery } from "@/hooks/use-jobs";
import { DEFAULT_STATUS_FILTER, statusFromParam } from "./inbox-view";

const SRC = path.resolve(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(SRC, rel), "utf8");
const DASH = "app/(site)/dashboard";

describe("prefetched queries keep their keys", () => {
  it("pins every key array", () => {
    expect({
      contentHubIntegrations: contentHubIntegrationsQuery("org1", "biz1").queryKey,
      contentHubCatalog: contentHubCatalogQuery.queryKey,
      pipelineIdeas: pipelineIdeasQuery.queryKey,
      planIdeas: planIdeasQuery.queryKey,
      inboxReviews: inboxReviewsQuery.queryKey,
      growthHome: growthV2HomeQuery("biz1").queryKey,
      growthHome90d: growthV2HomeQuery("biz1", "90d", "holdout").queryKey,
      commerceStores: commerceStoresQuery("biz1").queryKey,
      jobsRecent: jobsListQuery("recent").queryKey,
      jobsActive: jobsListQuery("active").queryKey,
      integrationsList: integrationsListQuery("org1", "biz1").queryKey,
    }).toMatchInlineSnapshot(`
      {
        "commerceStores": [
          "commerce-stores",
          "biz1",
        ],
        "contentHubCatalog": [
          "content-hub-catalog",
        ],
        "contentHubIntegrations": [
          "content-hub-integrations",
          "org1",
          "biz1",
        ],
        "growthHome": [
          "growth-v2",
          "biz1",
          "home",
          "7d",
          "last_period",
        ],
        "growthHome90d": [
          "growth-v2",
          "biz1",
          "home",
          "90d",
          "holdout",
        ],
        "inboxReviews": [
          "inbox-reviews",
        ],
        "integrationsList": [
          "integrations-list",
          "org1",
          "biz1",
        ],
        "jobsActive": [
          "jobs",
          "list",
          "active",
        ],
        "jobsRecent": [
          "jobs",
          "list",
          "recent",
        ],
        "pipelineIdeas": [
          "pipeline-ideas",
        ],
        "planIdeas": [
          "pipeline-ideas",
          "plan",
          "ideas",
        ],
      }
    `);
  });
});

describe("pages read the same objects the prefetch warms", () => {
  const cases: Array<[string, string]> = [
    ["components/content/create/use-create-session.ts", "useContentHubIntegrations()"],
    ["hooks/use-content-hub-integrations.ts", "contentHubIntegrationsQuery(org?._id, business?._id)"],
    [`${DASH}/content/plan/page.tsx`, "queryKey: planKeys.ideas"],
    // the Conversations lane: its first-render state is INBOX_FIRST_VIEW (nav-prefetch.ts)
    // (an address with no ?status= opens on DEFAULT_STATUS_FILTER: pinned below, so the warmed view is still the first one)
    ["components/inbox/conversations-pane.tsx", "useState<StatusFilter>(() => statusFromParam(params?.get(\"status\")))"],
    ["components/inbox/conversations-pane.tsx", "useWaConversations({ expiringOnly, assignee, tag, priority, topic: q ? null : topic, ...(q ? { q } : { status }) })"],
    ["components/inbox/conversations-pane.tsx", "useStorefrontChats({ expiringOnly, status, assignee, tag, priority, topic, enabled: !q })"],
    ["hooks/use-wa-conversations.ts", "const options = waConversationsOptions(business?._id"],
    ["hooks/use-wa-conversations.ts", "...storefrontChatsOptions(business?._id"],
    ["hooks/use-inbox-desk.ts", "...deskTagsQuery(biz)"],
    ["hooks/use-insights.ts", "...insightsQuery(org?._id ?? null"],
    [`${DASH}/integrations/page.tsx`, "integrationsListQuery(org?._id, business?._id)"],
    ["lib/api/growth-v2.ts", "useQuery(growthV2HomeQuery(business?._id, window, compare, range))"],
    ["hooks/use-commerce-stores.ts", "useQuery(commerceStoresQuery(business?._id, isAuthenticated))"],
    ["hooks/use-jobs.ts", "useQuery(jobsListQuery(status))"],
  ];
  it.each(cases)("%s uses %s", (file, needle) => {
    expect(read(file)).toContain(needle);
  });
  it("the Conversations lane with no ?status= starts on the status the prefetch warms", () => {
    expect(statusFromParam(null)).toBe(DEFAULT_STATUS_FILTER);
    expect(statusFromParam(undefined)).toBe(DEFAULT_STATUS_FILTER);
  });
});
