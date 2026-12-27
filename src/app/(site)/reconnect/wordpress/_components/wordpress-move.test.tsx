// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { momentIn, zoneWords, lastDayToMoveBack } from "./move-words";

const request = vi.fn();
vi.mock("@/lib/api", () => ({ api: { request: (...a: unknown[]) => request(...a) } }));
vi.mock("next/link", () => ({ default: ({ href, children, prefetch: _, ...rest }: { href: string; prefetch?: boolean; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("site=0123456789abcdef01234567&move=1") }));
let signedIn = true;
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: signedIn, isLoading: false, user: { email: "meera@marigoldhome.com" } }) }));

const { WordpressMove } = await import("./wordpress-move");
const { safeReturnTo } = await import("@/lib/safe-return-to");

/** The page against the api's own answers (wp-move lookup, approve, reject). */
const OLD = "https://marigoldhome.com";
const NEW = "https://shop.marigoldhome.com";
const view = { requestId: "f".repeat(32), back: false, from: OLD, to: NEW, check: "gone", businessName: "Marigold Home", timeZone: "Europe/London", shopify: false };
const named = { requestId: view.requestId, from: OLD, to: NEW, back: false, timeZone: "Europe/London" };
const refusal = (code: string, details?: unknown, status = 409, message = "Said by the api. Raise a ticket.") => Object.assign(new Error(message), { code, details, status });

let answers: Record<string, () => unknown>;
let sent: [string, Record<string, unknown>][] = [];
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  signedIn = true;
  sent = [];
  answers = { lookup: () => view, approve: () => ({ moved: true }), reject: () => ({ cancelled: true }) };
  request.mockReset();
  request.mockImplementation(async (path: string, opts: { body: string }) => {
    const what = path.replace("/v1/integrations/wordpress/move/", "");
    sent.push([what, JSON.parse(opts.body)]);
    return answers[what]!();
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const open = () => act(async () => root.render(<WordpressMove />));
const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.startsWith(label));
const press = (label: string) => act(async () => button(label)!.click());
const tick = () => act(async () => (host.querySelector('[role="checkbox"]') as HTMLElement).click());
const type = (code: string) =>
  act(async () => {
    const input = host.querySelector("input")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, code);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const enter = async (code = "K7PM-4XRT") => {
  await open();
  await type(code);
  await press("Continue");
};
const text = () => host.textContent ?? "";

describe("Site moved", () => {
  it("asks for the code first, and takes nothing shorter than one", async () => {
    await open();
    await type("K7PM-4XR");
    expect(button("Continue")!.disabled).toBe(true);
    expect(text()).not.toContain("marigoldhome.com/");
    expect(sent).toEqual([]);
  });

  it("shows both addresses, and moves only on the press, naming the new one", async () => {
    await enter();
    expect(sent).toEqual([["lookup", { code: "K7PM-4XRT" }]]);
    expect(text()).toContain("Move your site to a new address?");
    expect(text()).toContain(OLD);
    expect(text()).toContain("Business: Marigold Home");
    expect(text()).toContain("The website address in your business settings");
    expect(text()).not.toContain("Shopify");
    await press(`Move to ${NEW}`);
    expect(sent[1]).toEqual(["approve", { requestId: view.requestId, code: "K7PM-4XRT", to: NEW }]);
    expect(text()).toContain("Your site moved");
    expect(text()).toContain("Press \"Move back here\"".replace("Press", "press"));
  });

  it("★beside a Shopify store: says it is not touched", async () => {
    answers.lookup = () => ({ ...view, shopify: true });
    await enter();
    expect(text()).toContain("Your Shopify store is not affected.");
    expect(text()).not.toContain("business settings");
    await press(`Move to ${NEW}`);
    expect(text()).toContain("Your Shopify store is not affected.");
  });

  it("★an old address that could not be checked needs the tick, and the approval says it was given", async () => {
    answers.lookup = () => ({ ...view, check: "unchecked" });
    await enter();
    expect(button(`Move to ${NEW}`)!.disabled).toBe(true);
    await tick();
    await press(`Move to ${NEW}`);
    expect(sent[1]![1]).toMatchObject({ confirmUnchecked: true });
  });

  it("★an approval that finds it cannot check any more asks for the tick rather than failing", async () => {
    answers.approve = () => {
      throw refusal("MOVE_UNCHECKED");
    };
    await enter();
    await press(`Move to ${NEW}`);
    expect(text()).toContain("We couldn't check your old address");
    expect(button(`Move to ${NEW}`)!.disabled).toBe(true);
  });

  it("★moving back needs the tick, and Keep cancels the request", async () => {
    answers.lookup = () => ({ ...view, back: true, from: NEW, to: OLD, check: null, movedAt: "2026-12-27T09:00:00Z" });
    await enter();
    expect(text()).toContain("You moved on 27 December 2026. You can move back until 26 January 2027.");
    expect(button(`Move back to ${OLD}`)!.disabled).toBe(true);
    await press(`Keep ${NEW}`);
    expect(sent[1]).toEqual(["reject", { requestId: view.requestId, code: "K7PM-4XRT" }]);
    expect(text()).toContain("Your site was not moved back");
    expect(text()).toContain(`Peakhour still uses ${NEW}`);
  });

  it("★an old site still live: both addresses, nothing that says yes, and Cancel cancels", async () => {
    answers.lookup = () => {
      throw refusal("MOVE_OLD_STILL_LIVE", named);
    };
    await enter();
    expect(text()).toContain("Your old site is still live");
    expect(text()).toContain(`redirect it to ${NEW}`);
    expect(button("Move to")).toBeUndefined();
    await press("Cancel");
    expect(text()).toContain("Your site was not moved");
  });

  it("★an old site heard from lately: the dates on the business's clock", async () => {
    answers.lookup = () => {
      throw refusal("MOVE_OLD_SEEN", { ...named, seenAt: "2026-12-27T09:12:00Z", retryAfter: "2026-12-30T09:12:00Z" });
    };
    await enter();
    expect(text()).toContain("on 27 December 2026 at 09:12, London time.");
    expect(text()).toContain("start again after 30 December 2026 at 09:12.");
  });

  it("★a second look: Try again asks again with the same code", async () => {
    answers.approve = () => {
      throw refusal("MOVE_WAIT", { minutes: 3 });
    };
    await enter();
    await press(`Move to ${NEW}`);
    expect(text()).toContain("Try again in 3 minutes and we check once more.");
    expect(text()).toContain(OLD);
    await press("Try again");
    expect(sent.at(-1)).toEqual(["lookup", { code: "K7PM-4XRT" }]);
    expect(text()).toContain("Move your site to a new address?");
  });

  it.each([
    ["MOVE_ADDRESS_TAKEN", "This address can't be used here"],
    ["MOVE_ADDRESS_OWN_RECORD", "Your account already has this address"],
    ["MOVE_BACK_GONE", "The 30 days are over"],
    ["MOVE_NEW_UNCHECKED", "We couldn't check the new address"],
    ["MOVE_BACK_UNPROVEN", "We couldn't find your earlier site"],
    ["MOVE_BUSY", "This site is busy right now"],
    ["MOVE_HAS_STORE", "Your site can't move yet"],
  ])("%s has its screen and no way to say yes", async (code, title) => {
    answers.lookup = () => {
      throw refusal(code, named);
    };
    await enter();
    expect(text()).toContain(title);
    expect(button("Move to")).toBeUndefined();
    expect(text()).not.toContain("Raise a ticket. Raise a ticket");
  });

  it.each([
    ["MOVE_CODE_WRONG", { triesLeft: 3 }, 404, "You have 3 tries left."],
    ["MOVE_CODE_TOO_MANY", undefined, 429, "Too many wrong codes"],
    ["MOVE_CODE_EXPIRED", undefined, 409, "This code has expired or was used"],
    ["MOVE_CODE_REPLACED", undefined, 404, "This code is for another request"],
    ["RATE_LIMITED", undefined, 429, "Too many attempts"],
  ])("%s stays on the code", async (code, details, status, words) => {
    answers.lookup = () => {
      throw refusal(code, details, status);
    };
    await enter();
    expect(text()).toContain(words);
    expect(host.querySelector("input")).not.toBeNull();
  });

  it("a viewer is told who can", async () => {
    answers.lookup = () => {
      throw refusal("FORBIDDEN", undefined, 403);
    };
    await enter();
    expect(text()).toContain("You can't confirm this");
  });

  it("★no answer claims nothing about the request", async () => {
    answers.lookup = () => {
      throw new TypeError("offline");
    };
    await enter();
    expect(text()).toContain("We couldn't load this request");
    await press("Try again");
    expect(host.querySelector("input")).not.toBeNull();
  });

  it("signed out: sign in, and come back to the move", async () => {
    signedIn = false;
    await open();
    const href = host.querySelector('a[href^="/auth"]')!.getAttribute("href")!;
    expect(safeReturnTo(decodeURIComponent(href.split("next=")[1]!))).toBe("/reconnect/wordpress?site=0123456789abcdef01234567&move=1");
  });

  it("says the last day to move back as the api sends it", async () => {
    answers.approve = () => ({ moved: true, moveBackUntil: "2027-03-05T10:00:00Z" });
    await enter();
    await press(`Move to ${NEW}`);
    expect(host.textContent).toContain("You can move back until 5 March 2027");
  });

  it("help is a ticket, not an email", async () => {
    await open();
    expect(host.querySelector('a[href^="mailto:"]')).toBeNull();
    expect([...host.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toContain("/dashboard/support?raise=bug&about=wp-moved");
  });
});

describe("the dates", () => {
  it("are on the business's clock, and UTC is said when the zone cannot be read", () => {
    const at = new Date("2026-12-27T23:30:00Z");
    expect(momentIn(at, "Asia/Kolkata")).toBe("28 December 2026 at 05:00");
    expect(zoneWords("America/New_York")).toBe("New York time");
    expect(zoneWords("Nowhere/Land")).toBe("UTC");
    expect(lastDayToMoveBack(at, "Europe/London")).toBe("26 January 2027");
  });
});
