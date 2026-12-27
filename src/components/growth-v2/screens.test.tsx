import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider, type UseQueryResult } from "@tanstack/react-query";
import { FIXTURE_DECISIONS, FIXTURE_HOME, FIXTURE_RULES, PREVIEW_NOW, previewDecisions } from "@/lib/growth-v2-fixtures";
import type { DecisionsScreenData, DraftOffer, FirstRunDraftResponse } from "@/lib/api/growth-v2";
import { EMPTY_ANSWERS } from "@/lib/growth-v2-firstrun";
import { FirstRunView, type FirstRunViewProps } from "./first-run-screen";
import { MandateConfirmView, type MandateConfirmViewProps } from "./mandate-confirm";
import { QueryBoundary } from "./query-boundary";
import { GoalsBody } from "./goals-screen";
import { KIND_LABEL, STATUS_LABEL } from "@/lib/growth-v2-decisions";
import { Inbox } from "./decisions-screen";
import { LearningBlocks } from "./working-screen";
import { DecisionCard } from "./decision-card";

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz-1" } }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/growth", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
// The Decisions inbox reads the auth context only through its caller; the body itself takes plain props.

const html = (node: React.ReactElement) => renderToStaticMarkup(node);
const withClient = (node: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>;

describe("QueryBoundary", () => {
  const q = <T extends { preview: boolean; row?: string }>(data: T | undefined, isError = false) =>
    ({ data, isError, error: isError ? new Error("boom") : null, refetch: vi.fn() }) as unknown as UseQueryResult<T>;

  it("wears the Preview data banner on a preview, naming the row", () => {
    const out = html(<QueryBoundary query={q({ preview: true, row: "H3" })}>{() => <p>SCREEN-BODY</p>}</QueryBoundary>);
    expect(out).toContain("Preview data");
    expect(out).toContain("plan row H3");
    expect(out).toContain("SCREEN-BODY");
  });

  it("has no banner on live data", () => {
    const out = html(<QueryBoundary query={q({ preview: false })}>{() => <p>SCREEN-BODY</p>}</QueryBoundary>);
    expect(out).not.toContain("Preview data");
  });

  it("shows an error, not the screen and not sample data, when the query failed", () => {
    const out = html(<QueryBoundary query={q(undefined, true)}>{() => <p>SCREEN-BODY</p>}</QueryBoundary>);
    expect(out).not.toContain("SCREEN-BODY");
    expect(out).not.toContain("Preview data");
    expect(out).toContain("Couldn&#x27;t load this screen");
  });

  it("★keeps the screen when a refetch or a next page failed but there is data to show", () => {
    const out = html(<QueryBoundary query={q({ preview: false }, true)}>{() => <p>SCREEN-BODY</p>}</QueryBoundary>);
    expect(out).toContain("SCREEN-BODY");
    expect(out).not.toContain("Couldn&#x27;t load this screen");
  });

  it("shows a loading state before any data", () => {
    const out = html(<QueryBoundary query={q(undefined)}>{() => <p>SCREEN-BODY</p>}</QueryBoundary>);
    expect(out).toContain("aria-busy");
    expect(out).not.toContain("SCREEN-BODY");
  });
});

describe("the screens render their preview sample", () => {
  it("Decisions lists the queue, shows the council and keeps the preview's buttons off", () => {
    const result: DecisionsScreenData = { data: previewDecisions("open"), preview: true, hasMore: false };
    const out = html(withClient(<Inbox tab="waiting" result={result} currency="INR" unit={{ one: "booking", many: "bookings" }} businessName="Himalayan Trails" />));
    expect(out).toContain("Move ₹700 a week from X to Meta Advantage+ Leads");
    expect(out).toContain("The case for");
    expect(out).toContain("The case against");
    expect(out).toContain("Safety checks");
    // the badge itself: the preview's summary sentences also name Peakhour Summit, so a bare toContain cannot see the badge
    expect(out).toMatch(/>Peakhour Summit<\//);
    expect(out).not.toMatch(/[\u2122\u00ae]/);
    expect(out).not.toMatch(/Strategist|Critic|Chair|Growth Council/);
    expect(out).toContain("Also sent to WhatsApp on 26 Oct");
    expect(out).toContain("Preview data: nothing is sent.");
    expect(out).toMatch(/<button[^>]* disabled=""[^>]*>Approve/);
  });
});

describe("DecisionCard time rules", () => {
  const unit = { one: "booking", many: "bookings" };
  const proposed = FIXTURE_DECISIONS.decisions[0];
  const noop = () => {};

  it("turns Approve off and says so once the decision has expired", () => {
    const out = html(<DecisionCard decision={proposed} currency="INR" unit={unit} now={Date.parse(proposed.expiresAt!) + 3_600_000} onAction={noop} />);
    expect(out).toContain("This expired and nothing changed.");
    expect(out).toMatch(/<button[^>]* disabled=""[^>]*>Approve/);
  });

  it("keeps Approve on while it has time left", () => {
    const out = html(<DecisionCard decision={proposed} currency="INR" unit={unit} now={Date.parse(proposed.createdAt)} onAction={noop} />);
    expect(out).not.toMatch(/<button[^>]* disabled=""[^>]*>Approve/);
  });

  it("offers Undo until the api's window ends, and closes it after", () => {
    const applied = { ...proposed, status: "applied" as const, undoUntil: "2026-10-21T10:00:00Z", decidedBy: { via: "inapp" as const, at: "2026-10-20T10:00:00Z" } };
    const late = html(<DecisionCard decision={applied} currency="INR" unit={unit} now={Date.parse("2026-10-23T10:00:00Z")} onAction={noop} />);
    expect(late).toContain("undo window has passed");
    expect(late).not.toMatch(/Undo<\/button>/);
    const soon = html(<DecisionCard decision={applied} currency="INR" unit={unit} now={Date.parse("2026-10-20T20:00:00Z")} onAction={noop} />);
    expect(soon).toContain("You can undo this for another 14 hours.");
    expect(soon).toMatch(/Undo<\/button>/);
  });

  it("an applied decision with no undo window left offers no Undo at all", () => {
    const applied = { ...proposed, status: "applied" as const };
    const out = html(<DecisionCard decision={applied} currency="INR" unit={unit} now={Date.parse("2026-10-20T20:00:00Z")} onAction={noop} />);
    expect(out).toContain("undo window has passed");
    expect(out).not.toMatch(/Undo<\/button>/);
  });

  it("a held decision keeps Approve and Reject but not Not now", () => {
    const held = { ...proposed, status: "held" as const };
    const out = html(<DecisionCard decision={held} currency="INR" unit={unit} now={Date.parse(proposed.createdAt)} onAction={noop} />);
    expect(out).toContain("On hold");
    expect(out).toMatch(/>Approve<\/button>/);
    expect(out).toMatch(/>Reject<\/button>/);
    expect(out).not.toMatch(/>Hold<\/button>/);
  });
});

// -- H5: First run and the confirmation link -----------------------------------------------------

const OFFER_SALES: DraftOffer = {
  kind: "sales",
  source: "orders",
  optimizeFor: "value",
  label: "Sales",
  focusSuggestions: [{ by: "product_type", values: ["Sarees"], label: "Sarees", source: "revenue", revenue: 800000 }],
  focusWindowDays: 90,
  defaultTarget: { kind: "roas", value: 2.5, low: 1.5, high: 5 },
  targetSource: "playbook",
};
const OFFER_LEADS: DraftOffer = { kind: "leads", source: "win_definition", optimizeFor: "count", label: "Leads", focusSuggestions: [], targetSource: "merchant" };
const OFFER_STORE: DraftOffer = { kind: "store_visits", source: "ads_conversions", optimizeFor: "count", label: "Store visits", focusSuggestions: [], targetSource: "merchant" };

const OFFER_INSTALLS: DraftOffer = { kind: "app_installs", source: "app_analytics", optimizeFor: "count", label: "App installs", focusSuggestions: [], targetSource: "merchant" };

const DRAFT: FirstRunDraftResponse = {
  alreadyActive: false,
  currency: "INR",
  timeZone: { value: "Asia/Kolkata" },
  offers: [OFFER_SALES, OFFER_LEADS],
  locked: [],
  askAboutStores: false,
  playbook: { id: "growth-ecommerce-d2c", version: 1, title: "D2C" },
  channels: [
    { platform: "meta", role: "lead", monthlyShare: 0.625, reason: "Short videos.", connected: true, startingFrom: { layer: "playbook", label: "D2C" } },
    { platform: "google_ads", role: "test", monthlyShare: 0.375, reason: "Search on your products.", connected: false, startingFrom: { layer: "playbook", label: "D2C" } },
  ],
  ceilingBands: { currency: "INR", bands: [{ key: "starter", amount: 30000 }, { key: "steady", amount: 60000 }, { key: "growth", amount: 120000 }] },
  excludedByGuardrails: ["x"],
};

const noop = () => {};
const firstRun = (over: Partial<FirstRunViewProps> = {}): FirstRunViewProps => ({
  draft: DRAFT,
  answers: { ...EMPTY_ANSWERS, ceiling: "60000" },
  zone: "",
  signalStep: <p>SIGNAL-STEP</p>,
  blockedReason: undefined,
  onChooseTie: noop,
  onInPerson: noop,
  onOffer: noop,
  onFocus: noop,
  onCeiling: noop,
  onTarget: noop,
  onZone: noop,
  onSaveZone: noop,
  onSend: noop,
  ...over,
});

describe("First run", () => {
  it("asks the three questions, with only the offered outcomes, the focus picker and the playbook's target", () => {
    const out = html(<FirstRunView {...firstRun()} />);
    expect(out).toContain("What do you want more of?");
    expect(out).toContain("What is the most you&#x27;d spend in a month?");
    expect(out).toContain("What return do you need on your ad spend?");
    expect(out).toContain(">Sales<");
    expect(out).toContain(">Leads<");
    // never offered: store visits and calls, which the api did not offer this business
    expect(out).not.toContain("Store visits");
    expect(out).not.toContain(">Calls<");
    // sales shows the categories the shop really sold
    expect(out).toContain("Sarees");
    expect(out).toContain("Filled in by the D2C playbook");
    expect(out).toContain('value="2.5"');
    expect(out).toContain("SIGNAL-STEP");
  });

  it("offers store visits only when the api offered them, and then asks nothing about stores", () => {
    const withStore = html(<FirstRunView {...firstRun({ draft: { ...DRAFT, offers: [OFFER_SALES, OFFER_STORE] } })} />);
    expect(withStore).toContain("Store visits");
    expect(withStore).not.toContain("Do customers visit you in person?");
    const without = html(<FirstRunView {...firstRun()} />);
    expect(without).toContain("Do customers visit you in person?");
  });

  it("offers App installs only when the api offered them, with its hint and the unit 'install'", () => {
    const withInstalls = html(<FirstRunView {...firstRun({ draft: { ...DRAFT, offers: [OFFER_SALES, OFFER_INSTALLS] } })} />);
    expect(withInstalls).toContain("App installs");
    expect(withInstalls).toContain("Installs of your app");
    const without = html(<FirstRunView {...firstRun()} />);
    expect(without).not.toContain("App installs");
    expect(without).not.toContain("Installs of your app");
  });

  it("when a store is suspected but cannot be offered, says how to get store visits and still does not offer them", () => {
    const out = html(<FirstRunView {...firstRun({ draft: { ...DRAFT, askAboutStores: true } })} />);
    expect(out).toContain("verified Business Profile");
    expect(out).not.toContain(">Store visits<");
  });

  it("a business offered nothing is told what to connect, not shown a menu", () => {
    const out = html(<FirstRunView {...firstRun({ draft: { ...DRAFT, offers: [] }, blockedReason: "Nothing can be measured for this business yet." })} />);
    expect(out).toContain("Nothing can be measured for this business yet");
    expect(out).not.toContain(">Sales<");
    expect(out).not.toContain(">Leads<");
  });

  describe("FR: locked goals", () => {
    const NEED_CAT = { need: "booking_category", sentence: "Bookings are for travel and service businesses. If that is you, set your business category under Your business.", target: "your_business" as const };
    const NEED_GA = { need: "ga4_purchase_event", sentence: "Mark the action that counts as a key event in Google Analytics.", target: "ga4_key_events_help" as const, url: "https://support.google.com/analytics/answer/9267568" };
    const NEED_STORE = { need: "connect_store", sentence: "Connect your store so Peakhour can count your orders.", target: "connected_accounts" as const };
    const LOCKED = [
      { kind: "sales" as const, label: "Sales", needs: [NEED_STORE] },
      { kind: "bookings" as const, label: "Bookings", needs: [NEED_CAT] },
      { kind: "leads" as const, label: "Leads", needs: [NEED_GA] },
    ];

    it("PASS: locked goals show after the offered ones, dimmed, each with its first need's sentence and a link", () => {
      const out = html(<FirstRunView {...firstRun({ draft: { ...DRAFT, offers: [OFFER_LEADS], locked: LOCKED.slice(0, 2) } })} />);
      expect(out).toContain('data-testid="locked-goals"');
      expect(out.indexOf(">Leads<")).toBeLessThan(out.indexOf('data-testid="locked-goals"'));
      expect(out).toContain(NEED_CAT.sentence);
      expect(out).toContain(NEED_STORE.sentence);
      expect(out).toContain('href="/dashboard/growth/campaigns/audiences/business"');
      expect(out).toContain('href="/dashboard/integrations"');
      expect(out).toContain("opacity-70");
    });

    it("FAIL: a locked card cannot be selected, it is not a button and carries no pressed state", () => {
      const out = html(<FirstRunView {...firstRun({ draft: { ...DRAFT, offers: [OFFER_LEADS], locked: LOCKED } })} />);
      const block = out.slice(out.indexOf('data-testid="locked-goals"'));
      const locked = block.slice(0, block.indexOf("</ul>"));
      expect(locked).not.toContain("<button");
      expect(locked).not.toContain("aria-pressed");
      expect(locked.match(/aria-disabled="true"/g)).toHaveLength(3);
    });

    it("a need that points at Google's own page opens it in a new tab, with the api's address", () => {
      const out = html(<FirstRunView {...firstRun({ draft: { ...DRAFT, offers: [OFFER_LEADS], locked: LOCKED } })} />);
      expect(out).toContain('href="https://support.google.com/analytics/answer/9267568" target="_blank" rel="noreferrer noopener"');
    });

    it("the zero-offer message stays, and lists each need once", () => {
      const out = html(<FirstRunView {...firstRun({ draft: { ...DRAFT, offers: [], locked: [...LOCKED, { kind: "calls" as const, label: "Calls", needs: [NEED_STORE] }] } })} />);
      expect(visibleText(out)).toContain("Nothing can be measured for this business yet");
      expect(out).not.toContain('data-testid="locked-goals"');
      expect(out.split(NEED_STORE.sentence).length - 1).toBe(1);
      expect(out).toContain(NEED_CAT.sentence);
      expect(out).toContain(NEED_GA.sentence);
    });

    it("nothing locked shows no locked block, and no offers with nothing locked keeps the old words", () => {
      expect(html(<FirstRunView {...firstRun({ draft: { ...DRAFT, locked: [] } })} />)).not.toContain('data-testid="locked-goals"');
      const none = html(<FirstRunView {...firstRun({ draft: { ...DRAFT, offers: [], locked: [] } })} />);
      expect(visibleText(none)).toContain("Connect your shop, your inbox or your analytics");
    });

    it("★no retired word reaches the merchant in the locked words", () => {
      const out = visibleText(html(<FirstRunView {...firstRun({ draft: { ...DRAFT, offers: [OFFER_LEADS], locked: LOCKED } })} />));
      expect(out).not.toMatch(/mandate|intent|council|strategist|critic|chair/i);
    });
  });

  it("says a starting plan is being built while the api drafts a new type, and shows the draft beside it (PL-5b)", () => {
    const drafting = { ...DRAFT, newType: { state: "drafting" as const } };
    const out = html(<FirstRunView {...firstRun({ draft: drafting, buildingType: true })} />);
    expect(out).toContain("Building a starting plan for businesses like yours");
    // the rest of First run is not held hostage: the questions and the plan are on screen
    expect(out).toContain("SIGNAL-STEP");
    expect(out).toContain("Short videos.");
  });

  it("shows no building line once the wait is over or the api is not drafting (PL-5b)", () => {
    const drafting = { ...DRAFT, newType: { state: "drafting" as const } };
    expect(html(<FirstRunView {...firstRun({ draft: drafting, buildingType: false })} />)).not.toContain("Building a starting plan");
    expect(html(<FirstRunView {...firstRun()} />)).not.toContain("Building a starting plan");
  });

  it("asks 'Which best describes you?' on a tie, and shows no plan until it is answered", () => {
    const tie: FirstRunDraftResponse = { ...DRAFT, playbook: undefined, channels: [], tie: { candidates: [{ playbookId: "growth-travel", version: 1, title: "Travel" }, { playbookId: "growth-ecommerce-d2c", version: 1, title: "D2C" }] } };
    const out = html(<FirstRunView {...firstRun({ draft: tie })} />);
    expect(out).toContain("Which best describes you?");
    expect(out).toContain(">Travel<");
    expect(out).toContain(">D2C<");
    expect(out).not.toContain("Your first plan");
    expect(out).not.toContain("What do you want more of?");
  });

  it("shows the split of the ceiling, what is not connected, and what the guardrails left out", () => {
    const out = html(<FirstRunView {...firstRun()} />);
    expect(out).toContain("Your first plan");
    expect(out).toContain("63%");
    expect(out).toContain("₹37,500");
    expect(out).toContain("Not connected yet");
    expect(out).toContain("Left out because you turned them off in Autonomy settings: X");
  });

  it("asks for the time zone while there is none, prefilled with the suggestion", () => {
    const out = html(<FirstRunView {...firstRun({ draft: { ...DRAFT, timeZone: { absent: "No time zone is set for this business yet.", suggested: "Asia/Kolkata" } }, zone: "Asia/Kolkata" })} />);
    expect(out).toContain("Your time zone");
    // a picker with the suggestion chosen, shown with its offset: not a box that takes typed text
    expect(out).toMatch(/<button[^>]*id="first-run-zone"[^>]*role="combobox"/);
    expect(out).toContain("Asia/Kolkata (UTC+05:30)");
    expect(out).not.toMatch(/<input[^>]*id="first-run-zone"/);
    expect(html(<FirstRunView {...firstRun()} />)).not.toContain("Your time zone");
  });

  it("First run cannot submit typed text as the time zone: with none chosen the picker says so and Save is off", () => {
    const out = html(<FirstRunView {...firstRun({ draft: { ...DRAFT, timeZone: { absent: "No time zone is set for this business yet." } }, zone: "" })} />);
    expect(out).toContain("Choose your time zone");
    expect(out).toMatch(/<button[^>]* disabled=""[^>]*>Save time zone/);
  });

  it("keeps Start plan off, with the reason, until the plan can be started", () => {
    const off = html(<FirstRunView {...firstRun({ blockedReason: "Finish step 4 first: switch on your signal, or accept running without one." })} />);
    expect(off).toMatch(/<button[^>]* disabled=""[^>]*>Start plan/);
    expect(off).toContain("Finish step 4 first");
    const on = html(<FirstRunView {...firstRun()} />);
    expect(on).not.toMatch(/<button[^>]* disabled=""[^>]*>Start plan/);
    expect(on).toContain("Start plan");
  });

  it("GM-3: nothing is sent to WhatsApp to confirm, and the copy says Start plan is what starts it", () => {
    const out = html(<FirstRunView {...firstRun()} />);
    expect(out).not.toContain("Send to WhatsApp to confirm");
    expect(out).not.toContain("confirm on WhatsApp");
    expect(out).toContain("nothing spends until you say so");
    // the plan starts only from Start plan…, then its confirm box (closed until pressed)
    expect(out).toContain("Start plan…");
    expect(out).not.toContain("Start this plan?");
  });

  it("GM-3: a user without the spend role sees Start plan off, with 'Only an owner or admin can start the plan.'", () => {
    const out = html(<FirstRunView {...firstRun({ canStart: false })} />);
    expect(out).toMatch(/<button[^>]* disabled=""[^>]*>Start plan/);
    expect(out).toContain("Only an owner or admin can start the plan.");
    // an owner or admin (or a view that does not say) is not told so
    expect(html(<FirstRunView {...firstRun({ canStart: true })} />)).not.toContain("Only an owner or admin");
  });

  it("GM-3b: while the role is not known Start plan is off and says nothing about who may press it", () => {
    const out = html(<FirstRunView {...firstRun({ canStart: null })} />);
    expect(out).toMatch(/<button[^>]* disabled=""[^>]*>Start plan/);
    expect(out).not.toContain("Only an owner or admin");
  });

  it("after Start plan, says the plan has started (and no link was sent)", () => {
    const out = html(<FirstRunView {...firstRun({ sent: true })} />);
    expect(out).toContain("Your plan has started");
    expect(out).not.toContain("Check WhatsApp");
    expect(out).not.toContain("Send the link again");
    expect(out).toMatch(/<button[^>]* disabled=""[^>]*>Start plan/);
  });

  it("says why a send failed", () => {
    expect(html(<FirstRunView {...firstRun({ sendError: "Verify your WhatsApp number in Settings first." })} />)).toContain("Verify your WhatsApp number");
  });

  it("points a business that already has a plan at Goals instead of drafting again", () => {
    const out = html(<FirstRunView {...firstRun({ draft: { ...DRAFT, alreadyActive: true } })} />);
    expect(out).toContain("already running");
    expect(out).toContain("/dashboard/growth/goals");
    expect(out).not.toContain("What do you want more of?");
  });

  it("says it is drafting, and says so plainly when the draft failed", () => {
    expect(html(<FirstRunView {...firstRun({ draft: undefined })} />)).toContain("aria-busy");
    expect(html(<FirstRunView {...firstRun({ draft: undefined, loadFailed: true })} />)).toContain("couldn&#x27;t draft your plan");
  });
});

describe("The confirmation link page", () => {
  const LINK = { plan: "grow Sarees with at most INR 60000 a month in ad spend, aiming for a return of 2.5x on ad spend", sentTo: "ending 01", otpSent: false, change: false };
  const page = (over: Partial<MandateConfirmViewProps> = {}): MandateConfirmViewProps => ({ link: LINK, codeAsked: false, code: "", onCode: noop, onSend: noop, onConfirm: noop, ...over });

  it("shows the plan and where the code will go, and asks nothing until the person asks for a code", () => {
    const out = html(<MandateConfirmView {...page()} />);
    expect(out).toContain("Confirm your plan");
    expect(out).toContain("grow Sarees with at most INR 60000");
    expect(out).toContain("ending 01");
    expect(out).toContain("Nothing is spent until you enter the code");
    expect(out).toContain("Text me the code");
    expect(out).not.toContain("mandate-code");
  });

  it("after a code is sent, takes six digits and keeps Confirm off until they are in", () => {
    const half = html(<MandateConfirmView {...page({ codeAsked: true, code: "123" })} />);
    expect(half).toContain("mandate-code");
    expect(half).toMatch(/<button[^>]* disabled=""[^>]*>Confirm and start/);
    const full = html(<MandateConfirmView {...page({ codeAsked: true, code: "123456" })} />);
    expect(full).not.toMatch(/<button[^>]* disabled=""[^>]*>Confirm and start/);
  });

  it("goes straight to the code when one was already sent for the link", () => {
    expect(html(<MandateConfirmView {...page({ link: { ...LINK, otpSent: true }, codeAsked: true })} />)).toContain("mandate-code");
  });

  it("says a change is a change, and that the plan changes only on the code", () => {
    const out = html(<MandateConfirmView {...page({ link: { ...LINK, change: true } })} />);
    expect(out).toContain("Confirm this change to your plan");
    expect(out).toContain("Your plan changes only when you enter the code");
  });

  it("shows a wrong code's sentence and keeps the box, but shows a finished link's sentence with no box", () => {
    const wrong = html(<MandateConfirmView {...page({ codeAsked: true, code: "123456", error: "That code is not right." })} />);
    expect(wrong).toContain("That code is not right.");
    expect(wrong).toContain("mandate-code");
    const dead = html(<MandateConfirmView {...page({ codeAsked: true, dead: true, error: "This link has expired." })} />);
    expect(dead).toContain("This link has expired.");
    expect(dead).not.toContain("mandate-code");
  });

  it("confirms the plan is on, or that the change is saved, once the code is accepted", () => {
    const on = html(<MandateConfirmView {...page({ done: { activated: true, holdout: { started: true, method: "switchback" } } })} />);
    expect(on).toContain("Your plan is on");
    const changed = html(<MandateConfirmView {...page({ link: { ...LINK, change: true }, done: { activated: true, holdout: { started: false, reason: "kept" } } })} />);
    expect(changed).toContain("Your change is saved");
    expect(changed).not.toContain("Lift measurement has not started");
  });

  it("says when lift measurement did not start, without blocking the plan", () => {
    const out = html(<MandateConfirmView {...page({ done: { activated: true, holdout: { started: false, reason: "no regions" } } })} />);
    expect(out).toContain("Your plan is on");
    expect(out).toContain("Lift measurement has not started yet (no regions)");
  });

  it("shows a link that cannot be read as unusable, with no way to guess a code", () => {
    const out = html(<MandateConfirmView {...page({ link: undefined, loadError: "This link has expired. Links last 24 hours." })} />);
    expect(out).toContain("This link can&#x27;t be used");
    expect(out).toContain("Links last 24 hours");
    expect(out).not.toContain("mandate-code");
  });
});

// -- PL-3: Goals, "What do you sell?", and no "mandate" a merchant can see ----------------------------

/** The text a merchant reads: tags, attribute values and entities out. */
const visibleText = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

describe("PL-3: the Goals page", () => {
  it("lists every goal with its target, share and status, and each campaign with its goal or suggestion", () => {
    const out = html(withClient(<GoalsBody rules={FIXTURE_RULES} preview results={FIXTURE_HOME.goals.items} />));
    const text = visibleText(out);
    expect(text).toMatch(/Treks\s+Active/);
    expect(text).toContain("₹14,000 a month");
    expect(text).toContain("₹6,000 a month");
    expect(out).toContain('value="450"');
    expect(text).toContain("Which campaign serves which goal");
    // the campaign the merchant gave Treks, the one with a suggestion (pre-selected, marked), the one with none
    expect(out).toMatch(/<option value="treks" selected="">Treks<\/option>/);
    expect(text).toContain("Suggested");
    expect(text).toContain('mentions "homestay"');
    expect(out).toMatch(/<option value="stays" selected="">Stays<\/option>/);
    // a preview cannot change anything
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>Save<\/button>/);
  });
  it("limits are read-only here, with the way to change them", () => {
    const out = html(withClient(<GoalsBody rules={FIXTURE_RULES} preview={false} />));
    expect(visibleText(out)).toContain("Spend limits");
    expect(out).toContain('href="/dashboard/settings/autonomy"');
    expect(out).not.toMatch(/Guardrail/i);
  });
  it("one Save, off until something changed", () => {
    const out = html(withClient(<GoalsBody rules={{ ...FIXTURE_RULES, campaigns: [] }} preview={false} />));
    expect(out.match(/>Save</g)).toHaveLength(1);
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>Save<\/button>/);
    expect(visibleText(out)).toContain("Nothing to save.");
  });
  it("a plan of one active goal offers no \"No goal\": that goal owns every campaign", () => {
    const m = FIXTURE_RULES.mandate!;
    const one = { ...m, goals: [{ ...m.goals[0]!, share: 1 }] };
    const out = html(withClient(<GoalsBody rules={{ ...FIXTURE_RULES, mandate: one, campaigns: [{ ...FIXTURE_RULES.campaigns![0]!, how: "only" as const }] }} preview={false} />));
    expect(out).not.toContain(">No goal<");
  });
  it("★PL-4: a scheduled or ended goal shows the api's day words as they are, and the end-date note sits on its goal", () => {
    const text = visibleText(html(withClient(<GoalsBody rules={FIXTURE_RULES} preview results={FIXTURE_HOME.goals.items} />)));
    expect(text).toMatch(/Winter treks\s+Scheduled/);
    expect(text).toContain("1 Dec to 1 Feb");
    expect(text).toMatch(/Monsoon stays\s+Ended 15 Sep/);
    const m = FIXTURE_RULES.mandate!;
    const note = { id: "goal-ended-treks-2026-10-20", title: 'Your goal "Treks" reached its end date', detail: 'Your goal "Treks" reached its end date on 20 Oct. Add a new goal or extend this one; until then Peakhour will not raise spend.' };
    const out = html(withClient(<GoalsBody rules={{ ...FIXTURE_RULES, mandate: { ...m, goals: [{ ...m.goals[0]!, note }, ...m.goals.slice(1)] } }} preview={false} />));
    expect(out).toContain('data-note-id="goal-ended-treks-2026-10-20"');
    expect(visibleText(out)).toContain("reached its end date on 20 Oct");
  });
  it("a plan with no goals yet points to First run", () => {
    expect(visibleText(html(withClient(<GoalsBody rules={{ ...FIXTURE_RULES, mandate: undefined }} preview={false} />)))).toContain("There is no plan yet.");
  });
  it("an ended goal shows as ended, with no End button", () => {
    const m = FIXTURE_RULES.mandate!;
    const ended = { ...m, goals: [{ ...m.goals[0]!, share: 1 }, { ...m.goals[1]!, status: "done" as const, share: 0 }] };
    const out = html(withClient(<GoalsBody rules={{ ...FIXTURE_RULES, mandate: ended }} preview={false} />));
    expect(visibleText(out)).toMatch(/Stays\s+Ended/);
    // only the one active goal has the button (and it is off: it owns everything), the ended one has none
    expect(out.match(/End this goal/g) ?? []).toHaveLength(1);
  });
});

describe("PL-3: First run asks what the business sells first", () => {
  const line = (id: string, label: string, matched: boolean, min?: number) => ({ id, label, matched, score: matched ? 1 : 0, why: matched ? `Your catalog has ${label}.` : "Nothing points to it yet.", offers: [OFFER_SALES], locked: [], ...(min ? { minMonthlyBudget: min } : {}) });
  const LINES_DRAFT: FirstRunDraftResponse = {
    ...DRAFT,
    lines: [line("flights", "Flights", true, 30000), line("hotels", "Hotels", false), line("holidays", "Holidays", true, 10000)],
    campaigns: [
      { campaignId: "meta:1", platform: "meta", name: "Cheap airfare", status: "active", suggestedLineId: "flights", why: 'Its name or targeting mentions "airfare".' },
      { campaignId: "meta:2", platform: "meta", name: "Brand", status: "paused", why: "Nothing names a line." },
    ],
  };

  it("★pre-ticks the matched lines, drafts one goal each, suggests the split and asks each target, then gives the campaigns their goals", () => {
    const out = html(<FirstRunView {...firstRun({ draft: LINES_DRAFT })} />);
    const text = visibleText(out);
    expect(text).toContain("What do you want more of?");
    expect(out.match(/type="checkbox"[^>]*checked=""/g)).toHaveLength(2);
    expect(text).toContain("One goal for each");
    // the suggested split: 30,000 : 10,000 of the minimums
    expect(out).toContain('id="first-run-share-flights"');
    expect(out).toMatch(/id="first-run-share-flights"[^>]*value="75"/);
    expect(out).toMatch(/id="first-run-share-holidays"[^>]*value="25"/);
    expect(text).toContain("₹45,000");
    expect(text).toContain("What is one result worth paying for?");
    expect(out).toContain('id="first-run-target-flights"');
    expect(out).not.toContain('id="first-run-target-hotels"');
    // the one-goal form (its single ceiling-and-target boxes) is not shown beside it
    expect(out).not.toContain('id="first-run-target"');
    expect(text).toContain("Which goal does each campaign serve?");
    expect(out).toMatch(/<option value="flights" selected="">Flights<\/option>/);
  });
  it("one line ticked: one goal, no split, no campaign step", () => {
    const out = html(<FirstRunView {...firstRun({ draft: LINES_DRAFT, answers: { ...EMPTY_ANSWERS, ceiling: "60000", lines: ["hotels"] } })} />);
    const text = visibleText(out);
    expect(text).toContain("Your goal");
    expect(out).not.toContain("first-run-share-");
    expect(text).not.toContain("Which goal does each campaign serve?");
  });
  it("a playbook without lines skips the step: the three questions, as before", () => {
    const text = visibleText(html(<FirstRunView {...firstRun()} />));
    expect(text).not.toContain("What do you sell?");
    expect(text).toContain("What do you want more of?");
  });
});

describe("PL-3: no merchant-visible \"mandate\"", () => {
  it("★none of the Growth pages' rendered text says mandate", () => {
    const LINED: FirstRunDraftResponse = { ...DRAFT, lines: [{ id: "flights", label: "Flights", matched: true, score: 1, why: "x", offers: [OFFER_SALES], locked: [] }] };
    const pages = {
      goals: html(withClient(<GoalsBody rules={FIXTURE_RULES} preview results={FIXTURE_HOME.goals.items} />)),
      firstRun: html(<FirstRunView {...firstRun()} />),
      firstRunLines: html(<FirstRunView {...firstRun({ draft: LINED })} />),
      firstRunActive: html(<FirstRunView {...firstRun({ draft: { ...DRAFT, alreadyActive: true } })} />),
      ...Object.fromEntries(FIXTURE_DECISIONS.decisions.map((d) => [`decision ${d.id}`, html(withClient(<DecisionCard decision={d} currency="INR" unit={{ one: "booking", many: "bookings" }} now={PREVIEW_NOW} />))])),
    };
    for (const [name, out] of Object.entries(pages)) expect(visibleText(out), name).not.toMatch(/mandate/i);
    // the words a decision's kind and status are shown in
    expect([...Object.values(KIND_LABEL), ...Object.values(STATUS_LABEL)].filter((w) => /mandate/i.test(w))).toEqual([]);
  });
});

describe("What's working: the Tests table", () => {
  it("★keeps its Started column beside Version A and Version B", () => {
    const result = {
      preview: false,
      data: {
        experiments: [{ id: "e2", title: "Ads held out of some areas", status: "running", startedAt: "2026-11-01T00:00:00Z", lift: { absent: "no_holdout_reading_yet" }, kind: "holdout" }],
        creativePatterns: [],
        benchmarks: [],
        heatmap: { rows: [], columns: [], cells: [] },
        basis: { experiments: "", creativePatterns: "", benchmarks: "", heatmap: "" },
      },
    };
    const out = html(withClient(<LearningBlocks result={result as never} currency="INR" unitPlural="orders" unitObj={{ one: "order", many: "orders" }} />));
    const heads = [...out.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, "").trim());
    expect(heads).toEqual(expect.arrayContaining(["Test", "Channel", "Version A", "Version B", "Started", "Result"]));
    expect(heads.indexOf("Started")).toBe(heads.indexOf("Version B") + 1);
    expect(out).toContain("Nov");
  });
});
