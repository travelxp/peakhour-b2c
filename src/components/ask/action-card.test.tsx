// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { installDomStubs, mount, click, byName, type Mounted } from "./__tests__/dom";

const h = vi.hoisted(() => ({ role: "admin" as string | null, post: vi.fn(), del: vi.fn() }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: h.role ? [{ _id: "o1", role: h.role }] : [] }) }));
vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(public code: string, message: string, public status: number) {
      super(message);
    }
  }
  return { api: { post: h.post, put: vi.fn(), patch: vi.fn(), delete: h.del }, ApiError };
});

const { ActionCardView, roleNotice } = await import("./action-card");
const { ApiError } = await import("@/lib/api");
const { createAgent } = await import("@ui-sdk/react/agent");

const card = (over: Record<string, unknown> = {}, minRole = "admin") => ({
  kind: "pause_campaign",
  title: "Pause Diwali sale",
  body: "It stops spending today.",
  confirm: { route: "/v1/ads/c1/pause", method: "POST" as const, body: { reason: "ask" }, minRole: minRole as "admin" },
  cost: null,
  ...over,
});

let m: Mounted;
beforeAll(installDomStubs);
beforeEach(() => {
  h.role = "admin";
  h.post.mockReset().mockResolvedValue({});
  h.del.mockReset().mockResolvedValue({});
});
afterEach(() => m?.unmount());

describe("ActionCardView", () => {
  it("shows the title, body and a free confirm, and calls the card's route with its body", async () => {
    m = await mount(<ActionCardView card={card()} />);
    expect(m.container.textContent).toContain("Pause Diwali sale");
    expect(m.container.textContent).toContain("It stops spending today.");
    expect(m.container.querySelector('[data-slot="price"]')?.textContent).toBe("· free");
    await click(byName("Confirm: Pause Diwali sale"));
    expect(h.post).toHaveBeenCalledWith("/v1/ads/c1/pause", { reason: "ask" });
    expect(m.container.textContent).toContain("Done");
    expect(byName("Confirm:")).toBeNull();
  });

  it("shows the cost in Peaks beside the confirm", async () => {
    m = await mount(<ActionCardView card={card({ cost: 8 })} />);
    expect(m.container.querySelector('[data-slot="price"]')?.textContent).toContain("8");
  });

  it("uses DELETE without a body for a delete card", async () => {
    m = await mount(<ActionCardView card={card({ confirm: { route: "/v1/x/1", method: "DELETE", minRole: "member" } })} />);
    await click(byName("Confirm:"));
    expect(h.del).toHaveBeenCalledWith("/v1/x/1");
  });

  it("tells a member who is below the card's role, and will not confirm", async () => {
    h.role = "member";
    m = await mount(<ActionCardView card={card()} />);
    expect(m.container.textContent).toContain("Only an owner or admin can do this.");
    const b = byName("Confirm:") as HTMLButtonElement;
    expect(b.disabled || b.getAttribute("aria-disabled") === "true").toBe(true);
    await click(b);
    expect(h.post).not.toHaveBeenCalled();
  });

  it("lets an owner do an owner card, and not an admin", async () => {
    h.role = "admin";
    m = await mount(<ActionCardView card={card({}, "owner")} />);
    expect(m.container.textContent).toContain("Only the owner can do this.");
    m.unmount();
    h.role = "owner";
    m = await mount(<ActionCardView card={card({}, "owner")} />);
    expect(m.container.textContent).not.toContain("Only the owner");
  });

  it("treats a missing role as not allowed", async () => {
    h.role = null;
    m = await mount(<ActionCardView card={card({}, "member")} />);
    await click(byName("Confirm:"));
    expect(h.post).not.toHaveBeenCalled();
  });

  it("says the api's refusal in the role's words on 403, and the api's message otherwise, and offers Try again", async () => {
    h.post.mockRejectedValueOnce(new ApiError("FORBIDDEN", "no", 403));
    m = await mount(<ActionCardView card={card()} />);
    await click(byName("Confirm:"));
    expect(m.container.textContent).toContain(roleNotice("admin"));
    expect(byName("Try again")).not.toBeNull();
    h.post.mockRejectedValueOnce(new ApiError("X", "Campaign is already paused", 409));
    await click(byName("Try again"));
    expect(m.container.textContent).toContain("Campaign is already paused");
    h.post.mockRejectedValueOnce(new Error("net"));
    await click(byName("Try again"));
    expect(m.container.textContent).toContain("That did not work");
    await click(byName("Try again"));
    expect(m.container.textContent).toContain("Done");
  });

  it("is agent-ready: named, marked for a person, refused until approved", async () => {
    let approve = false;
    const agent = createAgent({ allow: (step) => !step.confirm || approve });
    m = await mount(<ActionCardView card={card({ cost: 8 })} />);
    const snap = agent.snapshot().filter((e) => !e.offPage && e.component !== "more");
    expect(snap.length).toBeGreaterThan(0);
    for (const e of snap) expect(e.label, `${e.component} has no name`).toBeTruthy();
    const step = { steps: [{ ref: "Confirm: Pause Diwali sale", action: "press" }] };
    expect((await agent.act(step)).ok).toBe(false);
    expect(h.post).not.toHaveBeenCalled();
    approve = true;
    expect((await agent.act(step)).ok).toBe(true);
    expect(h.post).toHaveBeenCalledOnce();
  });
});
