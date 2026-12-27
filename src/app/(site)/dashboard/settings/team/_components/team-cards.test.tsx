// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { TeamAreasAnswer, TeamMember } from "@/lib/auth";
import { AreasCard } from "./areas-card";
import { TIME_CHOICES, timeChoicesWith } from "@/lib/team-areas";
import { InviteCard } from "./invite-card";
import { MembersCard } from "./members-card";

const members: TeamMember[] = [
  { userId: "o", email: "asha@x.co", name: "Asha", role: "owner", lastLoginAt: null, isOwner: true },
  { userId: "m", email: "joe@x.co", name: "Joseph", role: "editor", lastLoginAt: null, isOwner: false, areas: ["support"] },
];
const noop = vi.fn();
const props = { members, currentRole: "owner", currentUserId: "o", busyUserIds: new Set<string>(), onRole: noop, onAreas: noop, onRemove: noop };

const answer = (over: Partial<TeamAreasAnswer["areas"][number]> = {}): TeamAreasAnswer => ({
  areas: [{ area: "support", label: "Support", covers: "customer messages on WhatsApp, Instagram and Facebook", queues: [{ label: "Inbox", href: "/dashboard/inbox" }], people: [], coveredByOwner: true, tell: { mode: "daily", at: "09:00" }, ...over } as never],
  owner: { userId: "o", name: "Asha" },
  timeZone: "Asia/Kolkata",
  defaultDailyAt: "09:00",
} as never);

describe("AreasCard time zone", () => {
  it("★A ZONE THAT COULD NOT BE READ SAYS SO WITH A TRY AGAIN, not 'no zone is set'", () => {
    const html = renderToStaticMarkup(<AreasCard areas={{ ...answer(), timeZone: null, timeZoneUnreadable: true } as never} failed={false} onRetry={noop} canEdit={false} busyAreas={new Set()} onTell={noop} />);
    // ★never named as India time: it says it could not be read
    expect(html).toContain("Times are in your business time zone, which couldn&#x27;t be read just now");
    expect(html).not.toContain("Kolkata");
    expect(html).not.toContain("India");
    expect(html).toContain("Try again");
    expect(html).not.toContain("No business time zone is set yet");
    const none = renderToStaticMarkup(<AreasCard areas={{ ...answer(), timeZone: null } as never} failed={false} onRetry={noop} canEdit={false} busyAreas={new Set()} onTell={noop} />);
    expect(none).toContain("No business time zone is set yet");
  });
});

describe("AreasCard without a setting", () => {
  it("★CONTENT HAS NO ALERT TO TIME: an area the api sends no tell for gets no choice (and no words about how it is told)", () => {
    const base = answer() as unknown as { areas: Array<Record<string, unknown>> };
    const noTell = { ...base, areas: [{ ...base.areas[0], area: "content", label: "Content", tell: undefined }] } as never;
    const html = renderToStaticMarkup(<AreasCard areas={noTell} failed={false} onRetry={noop} canEdit busyAreas={new Set()} onTell={noop} />);
    expect(html).toContain("Content");
    expect(html).not.toContain("How Content is told");
  });
});

describe("MembersCard", () => {
  it("shows the count, the Owner pill, Member for an editor and a Remove only on others", () => {
    const html = renderToStaticMarkup(<MembersCard {...props} />);
    expect(html).toContain("2 people");
    expect(html).toContain("Owner · all queues");
    expect(html).toContain("Role of Joseph");
    expect(html).not.toContain("Role of Asha");
    expect(html).toContain("Joseph");
  });
  it("★TWO PEOPLE WITH THE SAME NAME GET CONTROLS THAT SAY WHICH: the label carries the email, and a name used once stays plain", () => {
    const twins: TeamMember[] = [members[0]!, { userId: "m1", email: "joe1@x.co", name: "Joseph", role: "editor", lastLoginAt: null, isOwner: false, areas: [] }, { userId: "m2", email: "joe2@x.co", name: "Joseph", role: "editor", lastLoginAt: null, isOwner: false, areas: [] }];
    const html = renderToStaticMarkup(<MembersCard {...props} members={twins} />);
    expect(html).toContain("Role of Joseph (joe1@x.co)");
    expect(html).toContain("Areas of Joseph (joe2@x.co)");
    expect(html).toContain("Remove Joseph (joe2@x.co)");
    expect(renderToStaticMarkup(<MembersCard {...props} />)).toContain('"Role of Joseph"');
  });
  it("a Member reads the table and changes nothing", () => {
    const html = renderToStaticMarkup(<MembersCard {...props} currentRole="editor" currentUserId="m" />);
    expect(html).not.toContain("Role of Joseph");
    expect(html).not.toContain("Areas of Joseph");
    expect(html).toContain("Support");
    expect(html).toContain("Member");
  });
});

describe("MembersCard, round-1 review", () => {
  const coOwner: TeamMember = { userId: "c", email: "co@x.co", name: "Chitra", role: "owner", lastLoginAt: null, isOwner: false };
  it("a co-owner's role reads as plain text Owner to an admin, never a blank select", () => {
    const html = renderToStaticMarkup(<MembersCard {...props} members={[...members, coOwner]} currentRole="admin" currentUserId="m" />);
    expect(html).not.toContain("Role of Chitra");
    expect(html).toMatch(/Chitra[\s\S]*Owner/);
  });
  it("until the signed-in person is known there are no controls at all", () => {
    const html = renderToStaticMarkup(<MembersCard {...props} currentUserId={null} />);
    expect(html).not.toContain("Role of Joseph");
    expect(html).not.toContain("Remove Joseph");
  });
  it("★A LEGACY VIEWER THAT STILL HOLDS AREAS CAN BE CLEARED: the areas are read only and a Clear areas action is offered to an admin, never to a member, and never for a Viewer with none", () => {
    const legacy: TeamMember = { userId: "v", email: "vi@x.co", name: "Vikram", role: "viewer", lastLoginAt: null, isOwner: false, areas: ["support"] };
    const admin = renderToStaticMarkup(<MembersCard {...props} members={[...members, legacy]} />);
    expect(admin).toContain("Clear areas of Vikram");
    expect(admin).not.toContain("Areas of Vikram");
    expect(renderToStaticMarkup(<MembersCard {...props} members={[...members, legacy]} currentRole="editor" currentUserId="m" />)).not.toContain("Clear areas");
    expect(renderToStaticMarkup(<MembersCard {...props} members={[...members, { ...legacy, areas: [] }]} />)).not.toContain("Clear areas");
  });
  it("★TWO QUEUES WITH ONE LINK DO NOT COLLIDE: the Covers links are keyed by link and place", async () => {
    // a client render, which is where React reports a repeated key
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(<AreasCard areas={answer({ queues: [{ label: "Inbox", href: "/dashboard/inbox" }, { label: "Reviews", href: "/dashboard/inbox" }] })} failed={false} onRetry={noop} canEdit={false} busyAreas={new Set()} onTell={noop} />));
    expect(err.mock.calls.flat().join(" ")).not.toContain("same key");
    await act(async () => root.unmount());
    err.mockRestore();
  });
  it("★WHEN THE VIEWER IS AN OWNER, A CO-OWNER'S ROW HAS A ROLE SELECT with Owner as the current choice; an admin still reads it as text", () => {
    const co: TeamMember = { userId: "c", email: "co@x.co", name: "Chitra", role: "owner", lastLoginAt: null, isOwner: false };
    expect(renderToStaticMarkup(<MembersCard {...props} members={[...members, co]} />)).toContain("Role of Chitra");
    expect(renderToStaticMarkup(<MembersCard {...props} members={[...members, co]} currentRole="admin" currentUserId="m" />)).not.toContain("Role of Chitra");
  });
  it("★THE FOOTER NAMES THE ZONE THE API SAYS IS IN FORCE (review round 12), and the pick-your-zone hint follows zoneIsFallback", () => {
    const render = (over: Record<string, unknown>) => renderToStaticMarkup(<AreasCard areas={{ ...answer(), ...over } as never} failed={false} onRetry={noop} canEdit={false} busyAreas={new Set()} onTell={noop} />);
    const fallback = render({ timeZone: null, timeZoneInForce: "Asia/Kolkata", zoneIsFallback: true });
    expect(fallback).toContain("Kolkata");
    expect(fallback).toContain("Pick your business time zone in Settings › General");
    // the zone is the API's, not a copy kept here: whatever it names is what the footer says
    expect(render({ timeZone: null, timeZoneInForce: "Europe/London", zoneIsFallback: true })).toContain("London");
    const own = render({ timeZone: "America/New_York", timeZoneInForce: "America/New_York", zoneIsFallback: false });
    expect(own).toContain("New York");
    expect(own).not.toContain("Pick your business time zone");
    expect(own).not.toContain("Kolkata");
  });
  it("★THE AREAS FOOTER NAMES THE ZONE AS THE PICKER DOES, and with no business zone says to pick one (a link), never 'India time'", () => {
    const withZone = renderToStaticMarkup(<AreasCard areas={answer()} failed={false} onRetry={noop} canEdit={false} busyAreas={new Set()} onTell={noop} />);
    expect(withZone).toContain("Kolkata");
    expect(withZone).not.toContain("India time");
    expect(withZone).not.toContain("Pick your business time zone");
    const none = renderToStaticMarkup(<AreasCard areas={{ ...answer(), timeZone: null }} failed={false} onRetry={noop} canEdit={false} busyAreas={new Set()} onTell={noop} />);
    expect(none).toContain("Pick your business time zone in Settings › General");
    expect(none).toContain('href="/dashboard/settings"');
    expect(none).not.toContain("India time");
  });
  it("★A FAILED PENDING-INVITES REFRESH KEEPS THE LIST with a stale note and a Try again button; with nothing loaded it says so", () => {
    const inv = [{ email: "new@x.co", role: "editor", invitedBy: "o", createdAt: "2026-12-01", expiresAt: "2026-12-08" } as never];
    const kept = renderToStaticMarkup(<InviteCard invites={inv} invitesFailed onRetry={noop} onInvite={async () => true} onResend={noop} onRevoke={noop} resending={new Set()} formatDate={(d) => d} emailId="e" />);
    expect(kept).toContain("new@x.co");
    expect(kept).toContain("may be out of date");
    expect(kept).toContain("Try again");
    const empty = renderToStaticMarkup(<InviteCard invites={[]} invitesFailed onRetry={noop} onInvite={async () => true} onResend={noop} onRevoke={noop} resending={new Set()} formatDate={(d) => d} emailId="e" />);
    expect(empty).toContain("could not be read");
    expect(empty).toContain("Try again");
  });
  it("an admin gets an area chooser next to the owner's pill; a member does not", () => {
    const admin = renderToStaticMarkup(<MembersCard {...props} currentRole="admin" currentUserId="m" />);
    expect(admin).toContain("Owner · all queues");
    expect(admin).toContain("Areas of Asha");
    const member = renderToStaticMarkup(<MembersCard {...props} currentRole="editor" currentUserId="m" />);
    expect(member).not.toContain("Areas of Asha");
  });
  it("the Person cell uses the name fallback, with no blank name and no empty email line", () => {
    const nameless: TeamMember = { userId: "n", email: "nina@x.co", name: "  ", role: "editor", lastLoginAt: null, isOwner: false };
    const html = renderToStaticMarkup(<MembersCard {...props} members={[members[0], nameless]} />);
    expect(html).toContain("nina@x.co");
    expect(html).not.toMatch(/font-medium">\s*<\/div>/);
  });
});

describe("round-3 review", () => {
  it("a stored summary time that is not on the list is added as itself; a listed one adds nothing", () => {
    expect(timeChoicesWith("09:15").some((t) => t.value === "09:15" && t.label === "9:15")).toBe(true);
    expect(timeChoicesWith("09:30")).toBe(TIME_CHOICES);
  });
});

describe("round-2 review", () => {
  it("an admin's area chooser on the owner's row also waits for the signed-in person", () => {
    const html = renderToStaticMarkup(<MembersCard {...props} currentRole="admin" currentUserId={null} />);
    expect(html).toContain("Owner · all queues");
    expect(html).not.toContain("Areas of Asha");
  });
  it("a refresh that fails with a list already loaded keeps the list and says so; the error box is only for nothing loaded", () => {
    const stale = renderToStaticMarkup(<AreasCard areas={answer()} failed onRetry={noop} canEdit={false} busyAreas={new Set()} onTell={noop} />);
    expect(stale).toContain("Inbox");
    expect(stale).toContain("Could not refresh the areas");
    expect(stale).not.toMatch(/Couldn.{1,6}t load the areas/);
  });
  it("two areas can be saving at once: both controls are off, not only the last one", () => {
    const two = { ...answer(), areas: [answer().areas[0]!, { ...answer().areas[0]!, area: "sales", label: "Sales" }] } as TeamAreasAnswer;
    const html = renderToStaticMarkup(<AreasCard areas={two} failed={false} onRetry={noop} canEdit busyAreas={new Set(["support", "sales"] as const)} onTell={noop} />);
    expect((html.match(/disabled=""/g) ?? []).length).toBeGreaterThanOrEqual(2);
    const free = renderToStaticMarkup(<AreasCard areas={two} failed={false} onRetry={noop} canEdit busyAreas={new Set()} onTell={noop} />);
    expect(free).not.toContain('disabled=""');
  });
  it("★THE DATES WAIT FOR THE BUSINESS ZONE: held as an ellipsis while it is read, and replaced by 'Couldn't read the time zone' with a Retry when it cannot be", () => {
    const render = (dateZone: "ready" | "loading" | "unreadable") => renderToStaticMarkup(<InviteCard invites={[{ email: "new@x.co", role: "editor", invitedBy: "o", createdAt: "2026-12-01", expiresAt: "2026-12-08" } as never]} invitesFailed={false} onRetry={noop} onInvite={async () => true} onResend={noop} onRevoke={noop} resending={new Set()} formatDate={(d) => `on ${d}`} dateZone={dateZone} emailId="e" />);
    const loading = render("loading");
    expect(loading).toContain("invited …");
    expect(loading).toContain("expires …");
    expect(loading).not.toContain("on 2026-12-01");
    const bad = render("unreadable");
    expect(bad).toContain("Couldn&#x27;t read the time zone");
    expect(bad).toContain("Retry");
    expect(bad).not.toContain("on 2026-12-01");
    expect(render("ready")).toContain("invited on 2026-12-01");
  });
  it("a pending invitation shows when it expires beside when it was invited", () => {
    const html = renderToStaticMarkup(<InviteCard invites={[{ email: "new@x.co", role: "editor", invitedBy: "o", createdAt: "2026-12-01", expiresAt: "2026-12-08" } as never]} invitesFailed={false} onRetry={noop} onInvite={async () => true} onResend={noop} onRevoke={noop} resending={new Set()} formatDate={(d) => `on ${d}`} emailId="e" />);
    expect(html).toContain("invited on 2026-12-01");
    expect(html).toContain("expires on 2026-12-08");
  });
});

describe("AreasCard", () => {
  it("a failed read says so and never shows an empty list", () => {
    const html = renderToStaticMarkup(<AreasCard areas={null} failed onRetry={noop} canEdit busyAreas={new Set()} onTell={noop} />);
    expect(html).toMatch(/Couldn.{1,6}t load the areas/);
    expect(html).not.toContain("Nobody yet");
  });
  it("while loading it shows a loading state, not the list", () => {
    const html = renderToStaticMarkup(<AreasCard areas={null} failed={false} onRetry={noop} canEdit busyAreas={new Set()} onTell={noop} />);
    expect(html).toContain("Loading the areas");
  });
  it("an empty area names the owner, the footer line and the time zone show", () => {
    const html = renderToStaticMarkup(<AreasCard areas={answer()} failed={false} onRetry={noop} canEdit={false} busyAreas={new Set()} onTell={noop} />);
    expect(html).toContain("Nobody yet. Goes to Asha");
    expect(html).toContain("Daily summary at 9:00");
    expect(html).toContain("If nobody is in an area, its queue goes to the owner.");
    expect(html).toContain("Asia/Kolkata");
    expect(html).toContain("Inbox");
  });
  it("a member who cannot edit gets no select", () => {
    const html = renderToStaticMarkup(<AreasCard areas={answer({ tell: { mode: "now" } })} failed={false} onRetry={noop} canEdit={false} busyAreas={new Set()} onTell={noop} />);
    expect(html).toContain("Told at once");
    expect(html).not.toContain("How Support is told");
  });
});
