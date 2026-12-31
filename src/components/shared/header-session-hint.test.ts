/** What the server header tells the browser about a session (audit 2026-12-31, step 2): ask only when there may be one. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const req = vi.hoisted(() => ({ host: "peakhour.ai", cookies: {} as Record<string, string> }));
vi.hoisted(() => { process.env.NEXT_PUBLIC_API_URL = "https://api.peakhour.ai"; });
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: req.host }),
  cookies: async () => ({ get: (name: string) => (req.cookies[name] ? { value: req.cookies[name] } : undefined) }),
}));
vi.mock("next-intl/server", () => ({ getLocale: async () => "en", getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/catalog", () => ({ getPublicCatalog: async () => null, signupCta: () => ({ label: "Join", href: "/auth" }) }));
vi.mock("@/lib/pricing", () => ({ marketingTrialDays: async () => null }));
vi.mock("@/components/shared/header-nav", () => ({ HeaderNav: () => null }));
vi.mock("@/components/shared/language-switcher", () => ({ LanguageSwitcher: () => null }));

import { Header } from "./header";

const told = async () => {
  const { props } = (await Header()) as { props: { sessionHint: boolean; askSession: boolean } };
  return [props.sessionHint, props.askSession];
};

describe("the header's word on the session", () => {
  beforeEach(() => {
    req.host = "peakhour.ai";
    req.cookies = {};
  });

  it("says not to ask for a request with no session cookie", async () => {
    expect(await told()).toEqual([false, false]);
  });

  it("says to ask with either session cookie", async () => {
    for (const name of ["access_token", "refresh_token"]) {
      req.cookies = { [name]: "t" };
      expect(await told()).toEqual([true, true]);
    }
  });

  it("says to ask where the cookies cannot reach this server", async () => {
    req.host = "some-preview.vercel.app";
    expect(await told()).toEqual([false, true]);
  });
});
