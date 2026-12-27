import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ prefs: undefined as undefined | { dateFormat?: string } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { name: "Tara", preferences: h.prefs }, refreshUser: vi.fn() }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: () => "31/12/2026" }) }));
vi.mock("@/lib/auth", () => ({ updateProfile: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { DateFormatCard, DATE_FORMAT_OPTIONS } = await import("./date-format-card");

beforeEach(() => {
  h.prefs = undefined;
});

describe("DateFormatCard", () => {
  it("has no Save button: the card saves when the format changes", () => {
    const html = renderToStaticMarkup(<DateFormatCard />);
    expect(html).not.toMatch(/Save preferences/i);
    expect(html).toContain("Saved when you change it");
    expect(html).toContain("Preview: 31/12/2026");
  });
  it("points at General for time zone and numbers", () => {
    h.prefs = { dateFormat: "YYYY-MM-DD" };
    const html = renderToStaticMarkup(<DateFormatCard />);
    expect(html).toContain('href="/dashboard/settings"');
  });
  it("keeps every format the page offered before", () => {
    expect(DATE_FORMAT_OPTIONS.map((o) => o.value)).toEqual(["__browser__", "DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD", "DD-MM-YY ddd"]);
  });
});

describe("what is saved", () => {
  it("Browser default is sent as null so the api clears the stored format; a format is sent as itself", async () => {
    const { dateFormatPatch } = await import("./date-format-card");
    expect(dateFormatPatch("__browser__")).toEqual({ dateFormat: null });
    expect(dateFormatPatch("YYYY-MM-DD")).toEqual({ dateFormat: "YYYY-MM-DD" });
  });
});
