// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Button } from "@ui-sdk/react/button";
import { installDomStubs, mount, type Mounted } from "./__tests__/dom";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/overview", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, business: { _id: "b1" }, businesses: [] }) }));
vi.mock("@/components/ask/ask-conversation", () => ({ AskConversation: () => <Button>Ask answer chip</Button> }));
vi.mock("@/components/ask/ask-recent", () => ({ RecentThreads: () => <Button>Old conversation</Button> }));
vi.mock("@/components/ask/ask-toast", () => ({ AskToasts: () => null }));

const { AskWorkspace } = await import("@/components/ask/ask-workspace");
const { createAgent } = await import("@ui-sdk/react/agent");

let m: Mounted;
beforeAll(installDomStubs);
afterEach(() => m?.unmount());

describe("the Ask panel is hidden from the page agent", () => {
  it("an Ask control is not in the snapshot, while a page control beside it is", async () => {
    m = await mount(
      <div>
        <Button>Page button</Button>
        <AskWorkspace threadId="t" resume={false} onOpenThread={() => undefined} />
      </div>,
    );
    const agent = createAgent();
    const labels = JSON.stringify(agent.snapshot());
    expect(labels).toContain("Page button");
    expect(labels).not.toContain("Ask answer chip");
    expect(labels).not.toContain("Old conversation");
  });
});
