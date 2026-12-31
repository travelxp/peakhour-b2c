// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { momentIn, momentWithZone, dayIn, lastDayToMoveBack } from "./move-words";

const request = vi.fn();
vi.mock("@/lib/api", () => ({ api: { request: (...a: unknown[]) => request(...a) } }));
vi.mock("next/link", () => ({ default: ({ href, children, prefetch: _, ...rest }: { href: string; prefetch?: boolean; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("site=0123456789abcdef01234567&move=1") }));
let signedIn = true;
let businesses = [{ name: "Marigold Home" }];
let business = { _id: "one", name: "Marigold Home" };
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: signedIn, isLoading: false, user: { email: "meera@marigoldhome.com" }, business, businesses }) }));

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
  businesses = [{ name: "Marigold Home" }];
  business = { _id: "one", name: "Marigold Home" };
  sent = [];
  answers = { lookup: () => view, approve: () => ({ moved: true, moveBackUntil: "2027-03-05T10:00:00Z" }), reject: () => ({ cancelled: true }) };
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

  it("★a site with a WooCommerce store: says the store follows, and where it finishes", async () => {
    answers.lookup = () => ({ ...view, store: true });
    answers.approve = () => ({ moved: true, store: true, moveBackUntil: "2027-03-05T10:00:00Z" });
    await enter();
    expect(text()).toContain("Orders and products follow your store.");
    expect(text()).toContain("Links already sent to shoppers.");
    expect(text()).toContain("Your site map and product links, until Peakhour has read them again.");
    await press(`Move to ${NEW}`);
    expect(text()).toContain("Peakhour is reading your posts and products again.");
    expect(text()).toContain(`Open Peakhour in WordPress at ${NEW} and press "Check now". Your store finishes there. Until then, orders are not read.`);
  });

  it("★a store that needs no new key is not asked to \"Check now\", nor told orders are not read", async () => {
    answers.lookup = () => ({ ...view, store: true });
    answers.approve = () => ({ moved: true, store: true, storeReady: true });
    await enter();
    await press(`Move to ${NEW}`);
    expect(text()).toContain("Peakhour is reading your posts and products again.");
    expect(text()).not.toContain("Check now");
    expect(text()).not.toContain("orders are not read");
  });

  it("without a store nothing is said of orders or products", async () => {
    await enter();
    expect(text()).not.toContain("Orders and products follow your store.");
    expect(text()).not.toContain("shoppers");
    await press(`Move to ${NEW}`);
    expect(text()).toContain("Peakhour is reading your posts again.");
    expect(text()).not.toContain("Your store finishes there.");
  });

  it("★a store site whose old address could not be checked names its orders too", async () => {
    answers.lookup = () => ({ ...view, check: "unchecked", store: true });
    await enter();
    expect(text()).toContain("Peakhour stops getting its posts, products and orders.");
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
    expect(sent[1]).toEqual(["reject", { requestId: view.requestId, code: "K7PM-4XRT", to: OLD }]);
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
    ["MOVE_STORE_TAKEN", "This address already has a store", `Peakhour already has a store at ${NEW}.`],
    ["MOVE_STORE_THERE", "Your store is already connected there", `${NEW} already has its own connection for this store.`],
    ["MOVE_TWO_STORES", "This site has two stores linked", "We can't tell which one should move."],
  ])("★%s shows its drawn screen", async (code, title, sentence) => {
    answers.lookup = () => {
      throw refusal(code, named);
    };
    await enter();
    expect(text()).toContain(title);
    expect(text()).toContain(sentence);
    expect(text()).toContain("Raise a ticket and we'll help you.");
    expect(text()).toContain("Nothing was changed.");
    expect(button("Move to")).toBeUndefined();
    expect(button("Try again")).toBeUndefined();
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

describe("an answer that is not a plain yes or no", () => {
  const offline = () => {
    throw new TypeError("offline");
  };
  const fault = () => {
    throw refusal("INTERNAL", undefined, 500);
  };
  const made = { moved: true, back: false, from: OLD, to: NEW, moveBackUntil: "2027-03-05T10:00:00Z" };

  it.each([
    ["a dropped line", offline],
    ["a server fault", fault],
  ])("★%s on the move: says it cannot tell, and Try again sends the same approval", async (_name, lost) => {
    answers.approve = lost;
    await enter();
    await press(`Move to ${NEW}`);
    expect(text()).toContain("We couldn't tell whether your site movedTry again to check.");
    expect(text()).not.toContain("Nothing was changed");
    expect(button("Move to")).toBeUndefined();
    answers.approve = () => made;
    await press("Try again");
    expect(sent.at(-1)).toEqual(sent[1]);
    expect(sent.at(-1)![0]).toBe("approve");
    expect(text()).toContain("Your site moved");
    expect(text()).toContain("5 March 2027");
  });

  it("★the same for Cancel: the same cancel again, and a move made meanwhile is shown", async () => {
    answers.reject = fault;
    await enter();
    await press("Cancel");
    expect(text()).toContain("We couldn't tell whether your site moved");
    answers.reject = () => made;
    await press("Try again");
    expect(sent.at(-1)).toEqual(sent[1]);
    expect(sent.at(-1)![0]).toBe("reject");
    expect(text()).toContain("Your site moved");
    expect(text()).not.toContain("was not moved");
  });

  it("★a request replaced by the time it is cancelled moves nothing", async () => {
    answers.reject = () => {
      throw refusal("MOVE_CODE_REPLACED", undefined, 404);
    };
    await enter();
    await press("Cancel");
    expect(text()).toContain("Your site was not moved");
  });

  it.each(["MOVE_BUSY", "MOVE_NOT_TOLD"])("★%s at the approval: Try again approves again, and shows the move if it was made", async (code) => {
    answers.approve = () => {
      throw refusal(code, undefined, 409, "Peakhour couldn't email your team about this move. Try again in a few minutes, or raise a ticket.");
    };
    await enter();
    await press(`Move to ${NEW}`);
    expect(text().match(/raise a ticket/gi)!.length).toBe(code === "MOVE_NOT_TOLD" ? 2 : 1); // the page's own help link is one
    answers.approve = () => made;
    await press("Try again");
    expect(sent.at(-1)).toEqual(sent[1]);
    expect(text()).toContain("Your site moved");
  });

  it("★an ended session shows the way back in", async () => {
    answers.approve = () => {
      throw refusal("UNAUTHORIZED", undefined, 401);
    };
    await enter();
    await press(`Move to ${NEW}`);
    expect(text()).toContain("Sign in to continue");
  });

  it("★a tick does not carry to the next screen", async () => {
    answers.lookup = () => ({ ...view, check: "unchecked" });
    answers.approve = () => {
      throw refusal("MOVE_WAIT", { minutes: 3 });
    };
    await enter();
    await tick();
    await press(`Move to ${NEW}`);
    await press("Try again");
    expect(button(`Move to ${NEW}`)!.disabled).toBe(true);
  });

  it("★each new step takes the focus to its heading; arriving does not", async () => {
    await open();
    expect(document.activeElement).not.toBe(host.querySelector("h1"));
    await type("K7PM-4XRT");
    await press("Continue");
    expect(document.activeElement).toBe(host.querySelector("h1"));
  });

  it("★says which business is being worked in, only when there is more than one", async () => {
    await open();
    expect(text()).toContain("Business: Marigold Home");
    expect(text()).not.toContain("switch to that business");
    businesses = [{ name: "Marigold Home" }, { name: "Another" }];
    await open();
    expect(text()).toContain("You are working in Marigold Home. If this site belongs to another business, switch to that business first.");
  });

  it.each([
    ["the request", () => {}],
    ["a refusal of it", async () => press(`Move to ${NEW}`)],
    ["a lost answer", async () => press(`Move to ${NEW}`)],
  ])("★the business switched elsewhere over %s: the code again, typed code kept, nothing said of the request", async (what, then) => {
    answers.approve = () => {
      throw what === "a lost answer" ? new TypeError("offline") : refusal("MOVE_OLD_STILL_LIVE");
    };
    await enter();
    await then();
    business = { _id: "two", name: "Another" };
    await open();
    expect(text()).toContain("Enter the code from WordPress");
    expect(text()).not.toContain(NEW);
    expect(button("Cancel")).toBeUndefined();
    expect(host.querySelector("input")!.value).toBe("K7PM-4XRT");
    await press("Continue");
    expect(sent.at(-1)).toEqual(["lookup", { code: "K7PM-4XRT" }]);
    expect(text()).toContain(NEW);
  });

  it("★a limit met by a press sent again says it cannot tell, not that nothing changed", async () => {
    answers.approve = offline;
    await enter();
    await press(`Move to ${NEW}`);
    answers.approve = () => {
      throw refusal("RATE_LIMITED", undefined, 429);
    };
    await press("Try again");
    expect(text()).toContain("We couldn't tell whether your site moved");
    expect(text()).not.toContain("Nothing was changed");
  });

  it("★a move whose 30 days are over offers no way back and prints no date", async () => {
    answers.approve = () => ({ moved: true });
    await enter();
    await press(`Move to ${NEW}`);
    expect(text()).toContain("Your site moved");
    expect(text()).not.toContain("Changed your mind");
    expect(text()).not.toContain("undefined");
  });

  it("★the old site's last call is dated on the request's clock when the refusal names no other", async () => {
    answers.approve = () => {
      throw refusal("MOVE_OLD_SEEN", { seenAt: "2026-12-27T09:12:00Z" });
    };
    await enter();
    await press(`Move to ${NEW}`);
    expect(text()).toContain("on 27 December 2026 at 09:12, London time.");
  });
});

describe("the dates", () => {
  it("are on the business's clock, and UTC is said when the zone cannot be read", () => {
    const at = new Date("2026-12-27T23:30:00Z");
    expect(momentIn(at, "Asia/Kolkata")).toBe("28 December 2026 at 05:00");
    expect(momentWithZone(at, "America/New_York")).toBe("27 December 2026 at 18:30, New York time");
    // No zone to read: UTC, and every date says so.
    expect(dayIn(at, "Nowhere/Land")).toBe("27 December 2026 (UTC)");
    expect(momentWithZone(at, undefined)).toBe("27 December 2026 at 23:30 UTC");
    expect(lastDayToMoveBack(at, "Europe/London")).toBe("26 January 2027");
  });
});
