import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps } from "react";

// Markup only: every hook module is replaced so nothing here reaches the api, the router or the auth provider.
vi.mock("@/hooks/use-legal-holds", () => ({ useLegalHolds: () => ({}), useBusinessHold: () => ({}), useThreadHold: () => ({}) }));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ user: { _id: "u1", name: "Ada", preferences: { inboxAlerts: { newLead: false } } }, refreshUser: async () => {}, org: { _id: "o1" }, orgs: [{ _id: "o1", role: "owner" }], business: { _id: "b1" } }),
}));
vi.mock("@/hooks/use-wa-conversations", () => ({}));
const membersRead = vi.hoisted(() => ({ value: {} as { data?: unknown; isLoading?: boolean; isError?: boolean } }));
vi.mock("@/hooks/use-control-plane", () => ({ useOrgMembers: () => membersRead.value }));
const buttons = vi.hoisted(() => ({ clicks: [] as Array<(() => void) | undefined> }));
vi.mock("@/components/ui/button", async (orig) => {
  const real = await orig<typeof import("@/components/ui/button")>();
  return {
    ...real,
    Button: (p: React.ComponentProps<typeof real.Button>) => {
      buttons.clicks.push(p.onClick as (() => void) | undefined);
      return real.Button(p as never);
    },
  };
});

const { Bubble, DaySeparator } = await import("./message-bubble");
const { ThreadHeader } = await import("./thread-header");
const { WaNoticeCard } = await import("./conversations-pane");
const { StatusPill, ChannelChip, UnreadDot } = await import("./inbox-badges");
const { InboxAlertsCard } = await import("./inbox-alerts-card");

const here = (f: string) => readFileSync(join(__dirname, f), "utf8");

describe("dark mode: no hard-coded colour in the conversation markup", () => {
  // a Tailwind arbitrary colour (bg-[#dcf8c6]), or a hex literal anywhere in the file's code
  const HEX = /(?:bg|text|border|ring|fill|stroke|from|to|via)-\[#[0-9a-fA-F]{3,8}\]|["'`(]#[0-9a-fA-F]{3,8}["'`)]/;
  it.each(["message-bubble.tsx", "conversations-pane.tsx", "thread-header.tsx", "inbox-badges.tsx", "manage-panel.tsx"])("%s has none", (file) => {
    expect(here(file)).not.toMatch(HEX);
  });
  it("the page itself has none either (the old bubble colours lived there)", () => {
    const page = readFileSync(join(__dirname, "../../app/(site)/dashboard/inbox/page.tsx"), "utf8");
    expect(page).not.toMatch(HEX);
    expect(page).not.toContain("#dcf8c6");
    expect(page).not.toContain("#e5ddd5");
  });
  it("the matcher itself catches the old colours (the check is not inert)", () => {
    expect('className="bg-[#dcf8c6]"').toMatch(HEX);
    expect('className="bg-[#e5ddd5] p-3"').toMatch(HEX);
    expect("const c = '#fff'").toMatch(HEX);
  });
  it("the bubbles use theme tokens: the business's and assistant's lines are tinted success, the shopper's are a card", () => {
    const mine = renderToStaticMarkup(<Bubble role="merchant" content="On its way" sender="You · Inbox" />);
    const theirs = renderToStaticMarkup(<Bubble role="user" content="Where is it?" sender="Asha" />);
    expect(mine).toContain("bg-success/15");
    expect(mine).toContain("text-foreground");
    expect(theirs).toContain("bg-card");
    expect(theirs).toContain("text-card-foreground");
    expect(mine + theirs).not.toMatch(/#[0-9a-f]{3,8}/i);
    expect(renderToStaticMarkup(<Bubble role="assistant" content="x" sender="Peakhour AI" />)).toContain("bg-success/15");
  });
  it("a bubble shows its time when it has one, and nothing when it has not", () => {
    expect(renderToStaticMarkup(<Bubble role="user" content="hi" sender="Asha" time="08:05" />)).toContain("08:05");
    expect(renderToStaticMarkup(<Bubble role="user" content="hi" sender="Asha" />)).not.toContain("text-right");
  });
  it("a day separator names the day, and an empty label renders nothing", () => {
    expect(renderToStaticMarkup(<DaySeparator label="Yesterday" />)).toContain("Yesterday");
    expect(renderToStaticMarkup(<DaySeparator label="" />)).toBe("");
  });
});

describe("badges", () => {
  it("'Needs you' outranks 'With a human'; without it the status reads as before", () => {
    expect(renderToStaticMarkup(<StatusPill status="escalated" needsYou />)).toContain("Needs you");
    expect(renderToStaticMarkup(<StatusPill status="escalated" needsYou />)).not.toContain("With a human");
    expect(renderToStaticMarkup(<StatusPill status="escalated" />)).toContain("With a human");
    expect(renderToStaticMarkup(<StatusPill status="active" />)).toContain("Active");
  });
  it("the channel chip names the channel, and the unread dot is announced", () => {
    expect(renderToStaticMarkup(<ChannelChip channel="storefront" />)).toContain("Website chat");
    expect(renderToStaticMarkup(<ChannelChip channel="whatsapp" />)).toContain("WhatsApp");
    expect(renderToStaticMarkup(<UnreadDot />)).toContain('aria-label="Unread"');
  });
});

describe("honest states: the card says what to do", () => {
  it("not connected: a Connect WhatsApp link to the WhatsApp page, and never 'Couldn't load'", () => {
    const html = renderToStaticMarkup(<WaNoticeCard state="not_connected" />);
    expect(html).toContain("Connect WhatsApp to see your conversations");
    expect(html).toContain('href="/dashboard/content/whatsapp"');
    expect(html).toContain(">Connect WhatsApp<");
    expect(html).not.toMatch(/couldn.t load/i);
  });
  it("needs re-auth: a Reconnect link", () => {
    const html = renderToStaticMarkup(<WaNoticeCard state="needs_reauth" />);
    expect(html).toContain("Reconnect WhatsApp");
    expect(html).toContain('href="/dashboard/content/whatsapp"');
  });
  it("not available yet: the sentence, and no button to press", () => {
    const html = renderToStaticMarkup(<WaNoticeCard state="not_available" />);
    expect(html).toContain("WhatsApp isn&#x27;t available yet");
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("<button");
  });
  it("PASS: a working connection shows no card", () => {
    expect(renderToStaticMarkup(<WaNoticeCard state="ok" />)).toBe("");
  });
});

describe("the thread header on a phone", () => {
  type Props = ComponentProps<typeof ThreadHeader>;
  const menu: Props["menu"] = { hold: { available: true, label: "Put on legal hold", start: () => {} }, canExport: true, exporting: false, onExport: () => {} };
  const base: Props = {
    title: "Asha with a very long contact name that would push the actions off a 375 pixel screen",
    channel: "whatsapp",
    sub: <span>WhatsApp</span>,
    onBack: () => {},
    done: { kind: "done" as const, pending: false, disabled: false, onClick: () => {} },
    menu,
  };
  const html = (over: Partial<Props> = {}) => renderToStaticMarkup(<ThreadHeader {...base} {...over} />);

  it("has a back button that only shows below lg", () => {
    const back = /<button[^>]*aria-label="Back to conversations"[^>]*>/.exec(html())![0];
    expect(back).toContain("lg:hidden");
  });
  it("the title is the one thing that shrinks (min-w-0, flex-1, truncate); the actions never shrink", () => {
    const h = html();
    expect(h).toContain('class="min-w-0 flex-1"');
    expect(h).toContain("truncate");
    expect(h).toContain('class="flex shrink-0 items-center gap-2"');
  });
  it("everything beyond Assign and Done is behind ONE ⋯ menu, on every width", () => {
    const h = html();
    expect(h).not.toContain("header-actions-wide");
    const more = /<button[^>]*data-testid="header-more"[^>]*>/.exec(h)![0];
    expect(more).toContain('aria-label="More actions"');
    expect(more).not.toContain("lg:hidden");
  });
  it("★the status menu is gone: Done is ONE button, Reopen on a Done conversation, and there is no Take over or Hand back up here", () => {
    const h = html();
    expect(h).not.toContain("Conversation status");
    expect(h).not.toContain("combobox");
    expect(h).toMatch(/data-shortcut="done"[^>]*>Done</);
    expect(h).not.toContain("Take over");
    expect(h).not.toContain("Hand back");
    const reopen = html({ done: { kind: "reopen" as const, pending: false, disabled: false, onClick: () => {} } });
    expect(reopen).toMatch(/data-shortcut="done"[^>]*>Reopen</);
    expect(reopen).not.toContain("Mark done");
  });
  it("a viewer is offered no Done", () => {
    expect(html({ done: null })).not.toContain("data-shortcut");
  });
  it("the line under the name is the caller's, so the channel is words there and a logo on the avatar", () => {
    expect(html({ sub: <span>Website chat · waiting 3h 10m</span>, channel: "storefront" })).toContain("Website chat · waiting 3h 10m");
  });
  it("someone who may do none of the menu's things gets no menu", () => {
    const h = html({ menu: { hold: { available: false, label: "", start: () => {} }, canExport: false, exporting: false, onExport: () => {} } });
    expect(h).not.toContain("header-more");
  });
  it("a conversation with a menu action shows the menu (delete, tags, priority, customer)", () => {
    const only = { hold: { available: false, label: "", start: () => {} }, canExport: false, exporting: false, onExport: () => {} };
    for (const extra of [{ onDeleteContact: () => {} }, { onTags: () => {} }, { priority: { high: false, disabled: false, onToggle: () => {} } }, { customer: { shown: false, onToggle: () => {}, onNote: () => {} } }])
      expect(html({ menu: { ...only, ...extra } })).toContain("header-more");
  });
});

describe("Settings: inbox emails", () => {
  it("an owner sees the three switches, with the one they turned off off", () => {
    const h = renderToStaticMarkup(<InboxAlertsCard role="owner" />);
    expect(h).toContain("A shopper is waiting for a reply");
    expect(h).toContain("A new lead arrives");
    expect(h).toContain("A review of two stars or fewer");
    // newLead was saved as false in the mocked profile; the other two are absent = on
    const newLead = /<button[^>]*id="alert-newLead"[^>]*>/.exec(h)![0];
    const needsHuman = /<button[^>]*id="alert-needsHuman"[^>]*>/.exec(h)![0];
    expect(newLead).toContain('aria-checked="false"');
    expect(needsHuman).toContain('aria-checked="true"');
  });
  it("an owner also sees 'A conversation is assigned to me'", () => {
    expect(renderToStaticMarkup(<InboxAlertsCard role="owner" />)).toContain("A conversation is assigned to me");
  });
  it("an editor sees ONLY the assigned switch: the other three are not theirs", () => {
    const h = renderToStaticMarkup(<InboxAlertsCard role="editor" />);
    expect(h).toContain("A conversation is assigned to me");
    expect(h).toContain('id="alert-assigned"');
    for (const other of ["A shopper is waiting for a reply", "A new lead arrives", "A review of two stars or fewer"]) expect(h).not.toContain(other);
    expect(h).not.toContain("These emails go to owners and admins");
  });
  it("★ONCE AREAS ARE IN USE AN ADMIN'S NOTE SAYS SETTINGS > TEAM DECIDES and which switches reach them; with no area in use it is the old note", () => {
    try {
      membersRead.value = { data: [{ userId: "u1", areas: ["sales"] }, { userId: "u2", areas: ["support"] }] };
      const html = renderToStaticMarkup(<InboxAlertsCard role="admin" />);
      expect(html).toContain("Settings › Team decides who is told about each kind");
      expect(html).toContain("a new lead arrives");
      expect(html).toContain("The others do nothing until you hold that area");
      membersRead.value = { data: [{ userId: "u1", areas: [] }] };
      expect(renderToStaticMarkup(<InboxAlertsCard role="admin" />)).toContain("These emails go to owners and admins");
      membersRead.value = { data: [{ userId: "u1", areas: [] }, { userId: "u2", areas: ["support"] }] };
      expect(renderToStaticMarkup(<InboxAlertsCard role="owner" />)).toContain("All of these switches reach you");
    } finally {
      membersRead.value = {};
    }
  });
  it("★AREAS ARE IN USE THE WAY THE API ROUTES THEM (review round 13): Content alone, or a viewer's stale area, is not in use; a non-viewer with Support, Sales or Owner is", () => {
    try {
      for (const data of [[{ userId: "u1", role: "admin", areas: [] }, { userId: "u2", role: "editor", areas: ["content"] }], [{ userId: "u1", role: "admin", areas: [] }, { userId: "u2", role: "viewer", areas: ["support"] }]]) {
        membersRead.value = { data };
        expect(renderToStaticMarkup(<InboxAlertsCard role="admin" />)).toContain("These emails go to owners and admins");
      }
      membersRead.value = { data: [{ userId: "u1", role: "admin", areas: ["sales"] }, { userId: "u2", role: "editor", areas: ["support"] }] };
      expect(renderToStaticMarkup(<InboxAlertsCard role="admin" />)).toContain("Settings › Team decides who is told about each kind");
    } finally {
      membersRead.value = {};
    }
  });
  it("★A CO-OWNER FOLLOWS THEIR AREAS, THE ORG OWNER HEARS EVERYTHING (as the api's pickPeople): the same role \"owner\", told apart by isOwner", () => {
    try {
      membersRead.value = { data: [{ userId: "u1", areas: ["sales"], isOwner: false }, { userId: "u2", areas: ["support"] }] };
      const co = renderToStaticMarkup(<InboxAlertsCard role="owner" />);
      expect(co).toContain("These switches reach you");
      expect(co).toContain("a new lead arrives");
      membersRead.value = { data: [{ userId: "u1", areas: ["sales"], isOwner: true }, { userId: "u2", areas: ["support"] }] };
      expect(renderToStaticMarkup(<InboxAlertsCard role="owner" />)).toContain("All of these switches reach you");
    } finally {
      membersRead.value = {};
    }
  });
  it("★AN OWNER OR ADMIN WHOSE MEMBER READ FAILED IS TOLD SO WITH A RETRY, not shown the plain note", () => {
    membersRead.value = { isError: true };
    try {
      for (const role of ["owner", "admin"]) {
        const html = renderToStaticMarkup(<InboxAlertsCard role={role} />);
        expect(html).toContain("Couldn&#x27;t read who is told about each queue");
        expect(html).toContain("Retry");
        expect(html).not.toContain("These emails go to owners and admins");
      }
      membersRead.value = { isError: true, data: [{ userId: "u1", areas: [] }] };
      expect(renderToStaticMarkup(<InboxAlertsCard role="admin" />)).not.toContain("Couldn&#x27;t read who is told");
    } finally {
      membersRead.value = {};
    }
  });
  it("★A MEMBER LIST THAT COULD NOT BE READ SAYS SO, but a refetch that fails while a list is already held does not hide the switches behind a warning", () => {
    membersRead.value = { isError: true };
    try {
      expect(renderToStaticMarkup(<InboxAlertsCard role="editor" />)).toContain("Could not read which areas you look after");
      expect(renderToStaticMarkup(<InboxAlertsCard role="editor" />)).toContain("Try again");
      membersRead.value = { isError: true, data: [{ userId: "u1", areas: ["support"] }] };
      expect(renderToStaticMarkup(<InboxAlertsCard role="editor" />)).not.toContain("Could not read which areas you look after");
    } finally {
      membersRead.value = {};
    }
  });
  it("★A MEMBER LIST THAT COULD NOT BE READ OFFERS A TRY AGAIN that reads it again (refetch), not a reload", () => {
    const refetch = vi.fn();
    membersRead.value = { isError: true, refetch } as never;
    buttons.clicks.length = 0;
    try {
      renderToStaticMarkup(<InboxAlertsCard role="editor" />);
      expect(buttons.clicks.at(-1)).toBeTypeOf("function");
      buttons.clicks.at(-1)!();
      expect(refetch).toHaveBeenCalledTimes(1);
    } finally {
      membersRead.value = {};
    }
  });
  it("a viewer and nobody see nothing: they get no emails", () => {
    for (const role of ["viewer", null]) expect(renderToStaticMarkup(<InboxAlertsCard role={role} />), String(role)).toBe("");
  });
});
