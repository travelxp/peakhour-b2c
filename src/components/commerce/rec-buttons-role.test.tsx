import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DECIDER_REASON, ROLE_NOTICE, SAFETY_REASON } from "@/lib/commerce-decide";

const access = vi.hoisted(() => ({ value: { known: true, canDecide: true, canAct: true } }));
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => access.value }));

const { ApproveRecButton, RejectRecButton, RoleNotice } = await import("./approve-rec-button");

const rec = { id: "r1", type: "restock", title: "Restock", suggestedDiscount: 0 } as never;
const decide = { isPending: false, variables: undefined, mutate: () => {} } as never;
const html = (el: React.ReactElement) => renderToStaticMarkup(el);

describe("role gate on recommendation buttons (OA5-1)", () => {
  beforeEach(() => { access.value = { known: true, canDecide: true, canAct: true }; });

  it("an owner or admin: nothing is disabled and no notice shows", () => {
    expect(html(<ApproveRecButton rec={rec} decide={decide} />)).not.toContain('disabled=""');
    expect(html(<RejectRecButton rec={rec} decide={decide} />)).not.toContain('disabled=""');
    expect(html(<RoleNotice />)).toBe("");
  });

  it("an editor may dismiss but not approve, with the reason as the title and the notice shown", () => {
    access.value = { known: true, canDecide: false, canAct: true };
    const a = html(<ApproveRecButton rec={rec} decide={decide} />);
    expect(a).toContain('disabled=""');
    expect(a).toContain(DECIDER_REASON);
    expect(html(<RejectRecButton rec={rec} decide={decide} />)).not.toContain('disabled=""');
    expect(html(<RoleNotice />)).toContain(ROLE_NOTICE);
  });

  it("a viewer can do neither; Not now says why", () => {
    access.value = { known: true, canDecide: false, canAct: false };
    const r = html(<RejectRecButton rec={rec} decide={decide} />);
    expect(r).toContain('disabled=""');
    expect(r).toContain(SAFETY_REASON);
  });
});
