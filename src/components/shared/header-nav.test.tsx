// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HeaderLabels } from "./header-nav";

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const route = vi.hoisted(() => ({ path: "/" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ logout: () => {}, ...auth.value }) }));
vi.mock("next/navigation", () => ({ usePathname: () => route.path }));

import { HeaderNav } from "./header-nav";

const labels = {
  navLinks: {}, signIn: "Sign in", dashboard: "Dashboard", userMenu: "User menu", openMenu: "Open menu", backToWebsite: "Back to website",
} as unknown as HeaderLabels;

const LOADING = { user: null, isAuthenticated: false, isLoading: true, isUnreachable: false, isSessionUnknown: true };
const SIGNED_OUT = { ...LOADING, isLoading: false, isSessionUnknown: false };
const UNREACHABLE = { ...LOADING, isLoading: false, isUnreachable: true };
/** Told "signed out", then a later re-check failed. */
const SIGNED_OUT_THEN_UNREACHABLE = { ...SIGNED_OUT, isUnreachable: true };
const SIGNED_IN = { user: { name: "Test Person", email: "t@example.com" }, isAuthenticated: true, isLoading: false, isUnreachable: false, isSessionUnknown: false };

/** What a visitor sees on the right of the bar. `reserved`: the signed-out buttons are in the page (seen or not), holding their width. */
function right(state: Record<string, unknown>, sessionHint: boolean) {
  auth.value = state;
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(<HeaderNav cta={{ label: "Join", href: "/auth" }} labels={labels} sessionHint={sessionHint} />), "text/html");
  const signIn = doc.querySelector('a[href="/auth"]');
  return {
    signIn: !!signIn && !signIn.closest(".invisible"),
    reserved: !!signIn,
    account: !!doc.querySelector('[aria-label="User menu"],[aria-label="Dashboard"]'),
    menu: !!doc.querySelector('[aria-label="Open menu"]'),
    back: doc.body.textContent!.includes("Back to website"),
  };
}

const ACCOUNT = { signIn: false, reserved: true, account: true, menu: true, back: false }; // menu: a phone keeps its way to the site's pages
const VISITOR = { signIn: true, reserved: true, account: false, menu: true, back: false };

// Owner, 2026-12-28: the menu flickered on auto sign-in ("Sign in", then the avatar, and the links slid sideways).
describe("the header does not swap while the session is being read", () => {
  beforeEach(() => { route.path = "/"; });

  it("shows the account button from the first paint to the answer, when there is a session cookie", () => {
    expect(right(LOADING, true)).toEqual(ACCOUNT);
    expect(right(SIGNED_IN, true)).toEqual(ACCOUNT);
  });

  it("keeps it when the account could not be read: that is not a sign-out", () => {
    expect(right(UNREACHABLE, true)).toEqual(ACCOUNT);
  });

  it("shows the sign-in buttons from the first paint to a visitor with no session cookie, and once an old one is refused", () => {
    expect(right(LOADING, false)).toEqual(VISITOR);
    expect(right(SIGNED_OUT, false)).toEqual(VISITOR);
    expect(right(UNREACHABLE, false)).toEqual(VISITOR);
    expect(right(SIGNED_OUT, true)).toEqual(VISITOR);
    expect(right(SIGNED_OUT_THEN_UNREACHABLE, true)).toEqual(VISITOR);
  });

  it("does the same on the sign-in page, where the other choice is Back to website", () => {
    route.path = "/auth";
    expect(right(LOADING, true)).toMatchObject({ account: true, back: false });
    expect(right(SIGNED_OUT, true)).toMatchObject({ account: false, back: true });
  });
});
