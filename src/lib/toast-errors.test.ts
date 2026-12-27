import { describe, it, expect, vi, beforeEach } from "vitest";

const errorToast = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (...args: unknown[]) => errorToast(...args) } }));

import {
  AI_UNAVAILABLE_COPY, CREDITS_EXHAUSTED_COPY,
  toastUnhandledApiError,
  toastAdAccountNotAuthorized,
  toastAdAccountForbidden,
} from "./toast-errors";
import { ApiError } from "@/lib/api";

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const REQ = "bc662f49-6c8a-41cb-9e40-5156925f6202";

/** The single toast the call produced. */
function shown() {
  expect(errorToast).toHaveBeenCalledTimes(1);
  const [title, opts] = errorToast.mock.calls[0] as [
    string,
    { description?: string; duration?: number } | undefined,
  ];
  return { title, description: opts?.description ?? "", duration: opts?.duration };
}

/** Every real failure has a request id — the api stamps meta.request_id
 *  on every envelope — so fixtures carry one unless testing its absence. */
function apiError(code: string, status: number, message = "raw provider text") {
  return new ApiError(code, message, status, REQ);
}

beforeEach(() => {
  errorToast.mockClear();
});

describe("retryability comes from the CODE, not the status", () => {
  it("does NOT tell the user to retry a platform rejection, despite its 502", () => {
    // THE motivating case. PROVIDER_4XX_* ships with HTTP 502, so a
    // status-based split gets this exactly backwards — and "try again in
    // a moment" on a 100%-reproducible bug is what hid it for months.
    toastUnhandledApiError(
      apiError("PROVIDER_4XX_CREATE_CAMPAIGN_GROUP", 502),
      "create the campaign",
      "LinkedIn",
    );
    const { title } = shown();
    expect(title).toBe("Couldn't create the campaign.");
    expect(title).not.toContain("Try again");
  });

  it("DOES tell the user to retry a genuine platform 5xx", () => {
    toastUnhandledApiError(apiError("PROVIDER_5XX_CREATE_CAMPAIGN", 502), "create the campaign");
    expect(shown().title).toBe("Couldn't create the campaign. Try again in a moment.");
  });

  it("does NOT retry a 2xx-with-no-id — a retry mints another orphan", () => {
    // provider_5xx_group_id_missing means LinkedIn 2xx'd the create and
    // omitted the id header: the group exists, we can't dedupe it, and
    // every retry leaves a fresh orphan in the customer's account.
    toastUnhandledApiError(apiError("PROVIDER_5XX_GROUP_ID_MISSING", 502), "create the campaign");
    expect(shown().title).not.toContain("Try again");
  });

  it("does NOT retry a route catch-all — those are config/programming faults", () => {
    // BOOST_FAILED etc. wrap a non-AdsOpError throw, e.g.
    // "LINKEDIN_CLIENT_ID is not set". Retrying is retrying forever.
    for (const code of ["BOOST_FAILED", "TARGETING_FAILED", "INTERNAL_ERROR", "ADAPTER_MISSING"]) {
      errorToast.mockClear();
      toastUnhandledApiError(apiError(code, 500), "create the campaign");
      expect(shown().title, code).not.toContain("Try again");
    }
  });

  it("treats a thrown non-ApiError as a connectivity problem", () => {
    // fetch rejects with a plain TypeError when the request never lands.
    toastUnhandledApiError(new TypeError("Failed to fetch"), "apply the targeting");
    expect(shown().title).toBe(
      "Couldn't apply the targeting. Check your connection and try again.",
    );
  });
});

describe("user-fixable codes keep their own advice", () => {
  // These must never collapse into "contact support" — they're reachable
  // unhandled on the X and optimizer surfaces, where there is no branch
  // above the helper.
  const cases: Array<[string, number, RegExp]> = [
    ["RATE_LIMITED", 429, /rate-limiting/i],
    ["NEEDS_REAUTH", 409, /reconnect/i],
    ["NOT_CONNECTED", 400, /Connected accounts/],
    ["NO_AD_ACCOUNT", 400, /ad account/i],
    ["FORBIDDEN", 403, /business/i],
    ["INVALID_TRANSITION", 409, /current state/i],
  ];

  for (const [code, status, expected] of cases) {
    it(`${code} gets actionable copy, not a support pointer`, () => {
      toastUnhandledApiError(apiError(code, status), "update the campaign");
      const { description } = shown();
      expect(description).toMatch(expected);
      expect(description).not.toMatch(/contact support/i);
    });
  }
});

describe("the ad-account refusals show the api's own sentence (MR-G1)", () => {
  for (const code of ["AD_ACCOUNT_NOT_IN_BUSINESS", "AD_ACCOUNT_NOT_CHOSEN", "AD_ACCOUNT_NOT_PROVEN", "AD_ACCOUNT_LOOKUP_FAILED"]) {
    it(`${code}: the api's sentence, never a support pointer`, () => {
      toastUnhandledApiError(apiError(code, 403, "That ad account is not one of this business's. Change it in Connected accounts."), "start the campaign");
      const { description, duration } = shown();
      expect(description).toBe("That ad account is not one of this business's. Change it in Connected accounts.");
      expect(description).not.toMatch(/contact support/i);
      expect(duration).toBeUndefined();
    });
  }
});

describe("permanent failures point at support, and survive being read", () => {
  it("quotes the request id and does not auto-dismiss", () => {
    toastUnhandledApiError(apiError("PROVIDER_4XX_CREATE_CAMPAIGN", 502), "create the campaign", "LinkedIn");
    const { description, duration } = shown();
    expect(description).toContain(`reference ${REQ}`);
    expect(description).toContain("LinkedIn rejected the request.");
    // A 4s auto-dismiss makes a 36-char uuid untranscribable.
    expect(duration).toBe(Infinity);
  });

  it("stays platform-neutral when the caller didn't name one", () => {
    // The optimizer board and X surfaces share this helper — naming the
    // wrong platform is worse than naming none.
    toastUnhandledApiError(apiError("PROVIDER_4XX_X", 502), "record the decision");
    const { description } = shown();
    expect(description).toContain("The request was rejected.");
    expect(description).not.toContain("LinkedIn");
  });

  it("names the platform the caller passed", () => {
    toastUnhandledApiError(apiError("PROVIDER_4XX_X", 502), "update the campaign status", "X");
    expect(shown().description).toContain("X rejected the request.");
  });

  it("still points at support with no request id to quote", () => {
    toastUnhandledApiError(
      new ApiError("PROVIDER_4XX_X", "raw", 502),
      "create the campaign",
    );
    const { description } = shown();
    expect(description).toMatch(/contact support\.$/);
    expect(description).not.toContain("reference");
  });
});

describe("retryable toasts stay a single sentence", () => {
  it("adds no description — a support reference is noise on a self-healing blip", () => {
    // Fixture carries a request id, which is the production case: this
    // must hold BECAUSE of the disposition, not because the id is absent.
    toastUnhandledApiError(apiError("PROVIDER_5XX_X", 502), "refresh the metrics");
    const { description, duration } = shown();
    expect(description).toBe("");
    expect(duration).toBeUndefined();
  });
});

describe("never leaks the raw provider message", () => {
  // Mirrors the engageErrorMessage convention (audience-panel.test.ts):
  // the api's message for these codes is LinkedIn's raw response body,
  // or an arbitrary exception string.
  const leaky = [
    apiError("PROVIDER_4XX_CREATE_CAMPAIGN", 502, '{"serviceErrorCode":100,"message":"secret-internal"}'),
    apiError("BOOST_FAILED", 502, "LINKEDIN_CLIENT_ID is not set"),
    apiError("INTERNAL_ERROR", 500, "E11000 duplicate key on secret-internal"),
    apiError("VALIDATION_AD_ACCOUNT_ID", 400, 'got "secret-internal"'),
    apiError("RATE_LIMITED", 429, "LinkedIn API 429: secret-internal"),
  ];

  for (const err of leaky) {
    it(`keeps ${err.code}'s raw text out of the toast`, () => {
      toastUnhandledApiError(err, "create the campaign", "LinkedIn");
      const { title, description } = shown();
      const rendered = `${title} ${description}`;
      // Guard against passing on empty output.
      expect(title.length).toBeGreaterThan(10);
      expect(rendered).not.toContain("secret-internal");
      expect(rendered).not.toContain("LINKEDIN_CLIENT_ID");
      expect(rendered).not.toContain("E11000");
    });
  }
});

describe("AD_ACCOUNT_NOT_AUTHORIZED never offers a reconnect", () => {
  // THE regression this code exists to end: the api used to answer this 403
  // with NEEDS_REAUTH, so every ads surface told the user to reconnect a
  // connection that was already healthy. Reconnecting cannot grant our app
  // access to an advertiser account.
  it("is not treated as user_fixable by the fallback handler", () => {
    toastUnhandledApiError(apiError("AD_ACCOUNT_NOT_AUTHORIZED", 403), "create the campaign", "LinkedIn");
    const { title, description, duration } = shown();
    const rendered = `${title} ${description}`;
    expect(rendered).not.toMatch(/reconnect/i);
    expect(rendered).not.toMatch(/try again/i);
    // Permanent: support, with the id, and no auto-dismiss.
    expect(description).toContain(`reference ${REQ}`);
    expect(duration).toBe(Infinity);
  });

  /**
   * The 403 case above passes even with the explicit `dispositionOf` line
   * deleted, because a 403 already falls through to "permanent" on the
   * status tail — so it documents intent without protecting it. THIS is
   * what the explicit line buys: on any status the tail would call
   * transient, the code still must not tell the user to retry a refusal
   * that will never change.
   */
  it.each([500, 502, 503])(
    "stays permanent on a %i, where the status tail would say 'try again'",
    (status) => {
      toastUnhandledApiError(
        apiError("AD_ACCOUNT_NOT_AUTHORIZED", status),
        "create the campaign",
        "LinkedIn",
      );
      const { title, description } = shown();
      expect(`${title} ${description}`).not.toMatch(/try again/i);
      expect(description).toContain(`reference ${REQ}`);
    },
  );

  // Split per status, and 500 is the one that PINS the disposition line:
  // at 403 the status tail already returns "permanent", so a 403-only case
  // would pass with the production line deleted — the same flaw called out
  // two tests above. Sharing one `it()` would also let a 403 failure mask
  // the 500 case.
  it.each([403, 500])(
    "AD_ACCOUNT_FORBIDDEN stays permanent on a %i, and never says reconnect",
    (status) => {
      toastUnhandledApiError(apiError("AD_ACCOUNT_FORBIDDEN", status), "activate the campaign", "LinkedIn");
      const { title, description, duration } = shown();
      const rendered = `${title} ${description}`;
      expect(rendered).not.toMatch(/reconnect/i);
      expect(rendered).not.toMatch(/try again/i);
      // A permanent toast has to survive being read and copied.
      expect(description).toContain(`reference ${REQ}`);
      expect(duration).toBe(Infinity);
    },
  );

  it("the dedicated forbidden helper keeps the api's message AND the reference", () => {
    // The message is authored server-side (it names the ad account), so it
    // renders verbatim — but the request id must not be dropped: this code
    // is the api's landing spot for any 403 it can't attribute, so "check
    // Campaign Manager" may find nothing and support needs the handle.
    toastAdAccountForbidden(
      apiError(
        "AD_ACCOUNT_FORBIDDEN",
        403,
        "LinkedIn refused this request for ad account 549055351. Check the account in LinkedIn Campaign Manager.",
      ),
      "fallback copy",
    );
    const { title, description, duration } = shown();
    expect(title).toContain("549055351");
    expect(title).not.toBe("fallback copy");
    expect(description).toContain(`reference ${REQ}`);
    expect(duration).toBe(Infinity);
  });

  it("the forbidden helper falls back when the throw isn't an ApiError", () => {
    toastAdAccountForbidden(new TypeError("Failed to fetch"), "fallback copy");
    const { title, description } = shown();
    expect(title).toBe("fallback copy");
    expect(description).toMatch(/contact support\.$/);
  });

  it("the dedicated helper names the cause without the provider body", () => {
    toastAdAccountNotAuthorized(
      apiError(
        "AD_ACCOUNT_NOT_AUTHORIZED",
        403,
        '{"code":"FORBIDDEN","message":"…Account Management list.","status":403}',
      ),
      "Boosting",
    );
    const { title, description, duration } = shown();
    expect(title).toBe("LinkedIn hasn't authorised Peakhour on this ad account yet.");
    expect(description).toMatch(/^Boosting can't work/);
    expect(description).toContain(`reference ${REQ}`);
    expect(`${title} ${description}`).not.toMatch(/reconnect/i);
    expect(`${title} ${description}`).not.toContain("FORBIDDEN");
    expect(duration).toBe(Infinity);
  });

  it("falls back to a plain support pointer with no request id", () => {
    toastAdAccountNotAuthorized(
      new ApiError("AD_ACCOUNT_NOT_AUTHORIZED", "raw", 403),
      "Updating targeting",
    );
    expect(shown().description).toMatch(/Please contact support\.$/);
  });
});

describe("no active plan (PLAN_INACTIVE)", () => {
  it("says no active plan with a Choose a plan action: not Buy Peaks, not a retry, not support", () => {
    toastUnhandledApiError(apiError("PLAN_INACTIVE", 402), "write the article");
    expect(errorToast).toHaveBeenCalledTimes(1);
    const [title, opts] = errorToast.mock.calls[0] as [string, { description?: string; action?: { label: string } }];
    expect(title).toBe("Couldn't write the article.");
    expect(opts.description).toBe("No active subscription. Choose a subscription to resume.");
    expect(opts.action?.label).toBe("Choose a subscription");
    expect(opts.description).not.toMatch(/support|reference|try again|Peaks to continue/i);
  });
});

describe("out of Peaks (CREDITS_EXHAUSTED)", () => {
  it("says nothing was charged and offers the Peaks page, not a retry and not support", () => {
    toastUnhandledApiError(apiError("CREDITS_EXHAUSTED", 429), "write the article");
    expect(errorToast).toHaveBeenCalledTimes(1);
    const [title, opts] = errorToast.mock.calls[0] as [string, { description?: string; duration?: number; action?: { label: string } }];
    expect(title).toBe("Couldn't write the article.");
    expect(opts.description).toBe(CREDITS_EXHAUSTED_COPY);
    expect(opts.description).toContain("nothing was charged");
    expect(opts.description).not.toMatch(/support|reference|try again/i);
    expect(opts.action?.label).toBe("Buy Peaks");
    expect(opts.duration).toBe(Infinity);
  });

  it("★AI_CREDITS_EXHAUSTED is OUR AI account, not the merchant's Peaks: it says so and never offers Buy Peaks", () => {
    for (const [code, status] of [["AI_CREDITS_EXHAUSTED", 402], ["AI_UNAVAILABLE", 503]] as const) {
      errorToast.mockClear();
      toastUnhandledApiError(apiError(code, status), "write the article");
      const opts = errorToast.mock.calls[0]![1] as { description?: string; action?: unknown };
      expect(opts.description).toBe(AI_UNAVAILABLE_COPY);
      expect(opts.action).toBeUndefined();
    }
  });

  it("PASS: other 429s are unchanged (an unknown 4xx code is still a support toast)", () => {
    toastUnhandledApiError(apiError("SOMETHING_ELSE", 429), "write the article");
    expect(errorToast.mock.calls[0]![1]).toMatchObject({ duration: Infinity });
  });
});

describe("the cap banner and the Peaks page say what is actually paused", () => {
  const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8").replace(/\r\n/g, "\n");
  it("no longer claims AI features are paused", () => {
    const banner = read("../components/dashboard/credits-cap-banner.tsx");
    const page = read("../app/(site)/dashboard/peaks/page.tsx");
    expect(banner).not.toContain("AI features are paused until");
    expect(banner).toContain("Your store&apos;s assistant is not answering shoppers, and new work will not start{resetDate ? `, until ${resetDate}` : \"\"}.");
    expect(page).not.toContain("AI features are paused until");
    expect(page).not.toContain("AI features pause when");
    expect(banner).not.toContain("AI features will pause");
    expect(page).toContain("Your store's assistant is not answering shoppers, and new work will not start, until your Peaks reset.");
  });
});
