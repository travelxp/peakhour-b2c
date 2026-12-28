// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.fn();
const query = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(query.value),
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ refreshUser: vi.fn() }) }));
vi.mock("@/lib/auth", () => ({
  sendMagicLink: vi.fn(),
  signInWithPassword: vi.fn(),
  updateProfile: vi.fn(),
  sendOtp: vi.fn(),
  verifyOtp: vi.fn(),
  acceptInvite: vi.fn(),
  verifyMagicLink: vi.fn(),
}));

import { sendMagicLink, updateProfile, sendOtp, verifyMagicLink, acceptInvite } from "@/lib/auth";
import { AuthFlow } from "./auth-flow";
import { PasswordSignIn } from "./password-signin";
import CompleteProfilePage from "./complete-profile/page";
import VerifyPage from "./verify/page";
import AcceptInvitePage from "./accept-invite/page";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
  query.value = "";
});

async function render(el: React.ReactElement) {
  await act(async () => {
    root.render(el);
  });
}

/** Tokens a kit element may carry: the kit's own classes, never a Tailwind utility (those lose to `.cx` rules). */
const KIT_TOKEN = /^(kit-[a-z0-9-]+|btn|dk|ln|q|pk|sm|kick|chip|wait|ok|mono|lucide[a-z0-9-]*)$/;
function expectNoUtilitiesOnKitElements() {
  for (const el of host.querySelectorAll<HTMLElement>("[class]")) {
    const tokens = [...el.classList];
    if (!tokens.some((t) => /^(kit-|btn$|kick$|chip$)/.test(t))) continue;
    for (const t of tokens) expect(t, `<${el.tagName.toLowerCase()} class="${el.className}">`).toMatch(KIT_TOKEN);
  }
}
const one = (sel: string) => host.querySelector<HTMLElement>(sel)!;
const byLabel = (text: string) => {
  const label = [...host.querySelectorAll("label")].find((l) => l.textContent === text)!;
  expect(label, `label ${text}`).toBeTruthy();
  return host.querySelector<HTMLInputElement>(`#${label.getAttribute("for")}`)!;
};
const button = (re: RegExp) => [...host.querySelectorAll("button")].find((b) => re.test(b.textContent ?? ""))!;

const flow = (extra: Partial<React.ComponentProps<typeof AuthFlow>> = {}) => (
  <AuthFlow signupMode="open" trialSignupMode="open" trialDays={null} {...extra} />
);

describe("/auth, email step", () => {
  it("has one h1, a labelled required email field with the same autocomplete, and the claims panel", async () => {
    await render(flow());
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(one("h1").textContent).toBe("Sign in with a link to your email.");
    const email = byLabel("Work email");
    expect(email.type).toBe("email");
    expect(email.required).toBe(true);
    expect(email.autocomplete).toBe("email");
    expect(email.classList.contains("kit-in")).toBe(true);
    const submit = button(/Email me a sign-in link/);
    expect(submit.type).toBe("submit");
    expect(submit.getAttribute("aria-disabled")).toBe("false");
    const panel = host.querySelectorAll('section[aria-label="What Peakhour does"]');
    expect(panel).toHaveLength(1);
    // The form is read before the panel, whatever the CSS draws first.
    expect(one("form").compareDocumentPosition(panel[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect([...panel[0].querySelectorAll(".kit-auth-nm")].map((n) => n.textContent)).toEqual([
      "Commerce Live",
      "Content Live",
      "Growth Live",
      "Support Coming soon",
      "Presence Beta",
    ]);
    expect(host.querySelector('a[href="/terms"]')).toBeTruthy();
    expect(host.querySelector('a[href="/privacy-policy"]')).toBeTruthy();
    expectNoUtilitiesOnKitElements();
  });

  it("says the link is emailed (not same-day access) while signups are gated", async () => {
    await render(flow({ signupMode: "closed" }));
    expect(host.textContent).toContain("We’ll email your link");
    expect(host.textContent).not.toContain("Live the same day");
  });

  it("announces a failed send in an alert region and keeps the form", async () => {
    vi.mocked(sendMagicLink).mockRejectedValue(new Error("boom"));
    await render(flow());
    expect(host.querySelector('[role="alert"]')).toBeNull();
    const email = byLabel("Work email");
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(email, "a@b.co");
      email.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      button(/Email me a sign-in link/).form!.requestSubmit();
    });
    const alert = host.querySelector('[role="alert"]');
    expect(alert).toBeTruthy();
    expect(alert!.classList.contains("kit-notice")).toBe(true);
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(byLabel("Work email").required).toBe(true);
    expectNoUtilitiesOnKitElements();
  });

  it("moves to the cooldown card with a polite status region and an aria-disabled resend", async () => {
    vi.mocked(sendMagicLink).mockResolvedValue({ outcome: "sent" } as never);
    await render(flow());
    const email = byLabel("Work email");
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(email, "a@b.co");
      email.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      button(/Email me a sign-in link/).form!.requestSubmit();
    });
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(one("h1").textContent).toBe("Your link is on its way");
    expect(document.activeElement).toBe(one("h1"));
    const resend = button(/Resend link/);
    expect(resend.getAttribute("aria-disabled")).toBe("true");
    expect(resend.getAttribute("aria-describedby")).toBe("resend-wait resend-status");
    expect(one("#resend-status").getAttribute("aria-live")).toBe("polite");
    expect(host.textContent).toContain("a@b.co");
    expectNoUtilitiesOnKitElements();
  });
});

describe("/auth, password sign-in", () => {
  it("renders nothing unless the API allows it", async () => {
    await render(<PasswordSignIn available={false} />);
    expect(host.innerHTML).toBe("");
  });

  it("keeps its labels, required fields and autocomplete values", async () => {
    await render(<PasswordSignIn available next={null} />);
    const email = byLabel("Email");
    const password = byLabel("Password");
    expect([email.type, email.required, email.autocomplete]).toEqual(["email", true, "username"]);
    expect([password.type, password.required, password.autocomplete]).toEqual(["password", true, "current-password"]);
    expect(button(/Sign in/).getAttribute("aria-disabled")).toBe("false");
    expect(host.querySelectorAll("h1")).toHaveLength(0);
    expectNoUtilitiesOnKitElements();
  });
});

describe("/auth/complete-profile", () => {
  it("profile step: one h1, labelled fields, the hint wired by aria-describedby", async () => {
    await render(<CompleteProfilePage />);
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    const name = byLabel("Full name");
    expect([name.required, name.autocomplete]).toEqual([true, "name"]);
    const mobile = byLabel("Mobile number (optional)");
    expect([mobile.required, mobile.autocomplete, mobile.type]).toEqual([false, "tel", "tel"]);
    expect(one("#mobile-hint").textContent).toContain("we'll text you a code");
    expect(mobile.getAttribute("aria-describedby")).toBe("mobile-hint");
    expect(button(/Continue/).disabled).toBe(true);
    expectNoUtilitiesOnKitElements();
  });

  it("OTP step: numeric one-time-code field, 6 digits, alert on a failed send", async () => {
    vi.mocked(updateProfile).mockResolvedValue(undefined as never);
    vi.mocked(sendOtp).mockResolvedValue(undefined as never);
    await render(<CompleteProfilePage />);
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    for (const [el, v] of [[byLabel("Full name"), "Asha"], [byLabel("Mobile number (optional)"), "+919876543210"]] as const) {
      await act(async () => {
        set.call(el, v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    await act(async () => {
      button(/Continue/).form!.requestSubmit();
    });
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(one("h1").textContent).toBe("Confirm your mobile number");
    const otp = byLabel("Verification code");
    expect(otp.autocomplete).toBe("one-time-code");
    expect(otp.inputMode).toBe("numeric");
    expect(otp.maxLength).toBe(6);
    expect(otp.pattern).toBe("[0-9]{6}");
    expect(otp.required).toBe(true);
    expect(button(/Confirm/).disabled).toBe(true);
    vi.mocked(sendOtp).mockRejectedValue("nope");
    await act(async () => {
      button(/Resend code/).click();
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("The code didn’t send. Try again.");
    expectNoUtilitiesOnKitElements();
  });
});

describe("/auth/verify", () => {
  it("shows one h1 and a status region while verifying", async () => {
    query.value = "token=t&uid=u";
    vi.mocked(verifyMagicLink).mockReturnValue(new Promise(() => {}) as never);
    await render(<VerifyPage />);
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(one("h1").textContent).toBe("Signing you in");
    expect(host.querySelector('[role="status"]')).toBeTruthy();
    expectNoUtilitiesOnKitElements();
  });

  it("announces an incomplete link in an alert, with one h1 and a way back", async () => {
    await render(<VerifyPage />);
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(one("h1").textContent).toBe("This link didn’t work");
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("This link is incomplete. Request a new sign-in link.");
    await act(async () => {
      button(/Request a new link/).click();
    });
    expect(push).toHaveBeenCalledWith("/auth");
    expectNoUtilitiesOnKitElements();
  });
});

describe("/auth/accept-invite", () => {
  it("shows an alert and one h1 when the invitation cannot be used", async () => {
    query.value = "token=t&email=a%40b.co";
    vi.mocked(acceptInvite).mockRejectedValue(new Error("Expired"));
    await render(<AcceptInvitePage />);
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(one("h1").textContent).toBe("This invitation can’t be used");
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Expired");
    expectNoUtilitiesOnKitElements();
  });

  it("shows the sign-up state with one h1 and the send button", async () => {
    query.value = "token=t&email=a%40b.co";
    vi.mocked(acceptInvite).mockResolvedValue({ status: "signup_required", message: "m", orgName: "Acme" } as never);
    await render(<AcceptInvitePage />);
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(one("h1").textContent).toBe("You're invited to Acme");
    expect(button(/Send sign-in link/).type).toBe("button");
    expectNoUtilitiesOnKitElements();
  });

  it("uses a status region while the invitation opens", async () => {
    query.value = "token=t&email=a%40b.co";
    vi.mocked(acceptInvite).mockReturnValue(new Promise(() => {}) as never);
    await render(<AcceptInvitePage />);
    expect(host.querySelector('[role="status"]')).toBeTruthy();
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expectNoUtilitiesOnKitElements();
  });
});

/** The claim in `?next=` goes with the sign-in request, so the api can admit a new merchant (WordPress: owner, 2026-12-26). */
describe("/auth, arriving from a claim link", () => {
  const send = async (next: string) => {
    query.value = `next=${encodeURIComponent(next)}`;
    vi.mocked(sendMagicLink).mockResolvedValue({ outcome: "sent" } as never);
    await render(flow());
    const email = byLabel("Work email");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(email, "a@b.co");
      email.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      button(/Email me a sign-in link/).form!.requestSubmit();
    });
    return vi.mocked(sendMagicLink).mock.calls[0]![1];
  };

  it("a WordPress claim link sends the site and token, and returns to the claim page", async () => {
    const next = "/claim/wordpress?site=0123456789abcdef01234567&t=tok";
    expect(await send(next)).toEqual({ returnTo: next, wordpressClaim: { site: "0123456789abcdef01234567", token: "tok" } });
  });

  it("a Shopify claim link sends what it always did", async () => {
    const next = "/claim/shopify?store=abc&t=tok";
    expect(await send(next)).toEqual({ returnTo: next, shopifyClaim: { store: "abc", token: "tok" } });
  });

  it.each(["/claim/wordpress?site=abc", "/dashboard?site=abc&t=tok"])("%s sends no claim", async (next) => {
    expect(await send(next)).toEqual({ returnTo: next });
  });
});
