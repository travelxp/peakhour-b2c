import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { PILLAR_COPY, SUB_COPY } from "@/lib/nav-copy";

/**
 * A merchant clicks "Publishing calendar" in the nav and lands on a page titled
 * "Content Calendar": two names for one place. For every dashboard route that
 * has a nav-copy entry, the page's title literal (PageHeader `title="..."` or
 * the first `<h1>` text) must equal the nav label, unless the route is listed
 * below with the reason it differs. A title built from an expression (e.g.
 * `title={navLabel(...)}`) is not a literal and is skipped: it cannot drift.
 */
const DASHBOARD = __dirname;

/** route -> why the page title is allowed to differ from its nav label. */
const ALLOWLIST: Record<string, string> = {
  // The Console sidebar names it "Calendar" (MAP A2); the page still carries its old title until the Content lane rebuilds it.
  "/dashboard/calendar": "Page says Publishing calendar, nav says Calendar: the Content lane retitles it in the calendar rebuild.",
  // Found once the check could see titles behind an icon prop. Lane L9 (Settings) retitles it "Team" per the Console redesign; then delete this line.
  "/dashboard/settings/team": "Page says Team & Permissions, nav says Team: L9 retitles it in the Settings rebuild.",
};

/**
 * The title literal of the first PageHeader/PageHead, read from the AST so a JSX value in an earlier prop
 * (`icon={<Foo />}` contains a `>`) cannot hide the title from the check, as the old regex did.
 */
export function pageTitleLiteral(src: string): string | null {
  const sf = ts.createSourceFile("x.tsx", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found: string | null = null;
  const visit = (n: ts.Node) => {
    if (found !== null) return;
    const open = ts.isJsxElement(n) ? n.openingElement : ts.isJsxSelfClosingElement(n) ? n : undefined;
    if (open && /^(PageHeader|PageHead)$/.test(open.tagName.getText())) {
      for (const a of open.attributes.properties) {
        if (!ts.isJsxAttribute(a) || a.name.getText() !== "title" || !a.initializer) continue;
        const init = a.initializer;
        if (ts.isStringLiteral(init)) found = init.text;
        else if (ts.isJsxExpression(init) && init.expression && (ts.isStringLiteral(init.expression) || ts.isNoSubstitutionTemplateLiteral(init.expression))) found = init.expression.text;
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (found !== null) return found;
  const h1 = src.match(/<h1(?:\s[^>]*)?>\s*([^<{][^<{]*?)\s*<\/h1>/);
  return h1 ? h1[1].replace(/\s+/g, " ") : null;
}

describe("dashboard page titles match the nav", () => {
  const routes = [...Object.keys(PILLAR_COPY), ...Object.keys(SUB_COPY)];
  const seen = new Set<string>();
  for (const route of routes) {
    if (seen.has(route)) continue;
    seen.add(route);
    const file = path.join(DASHBOARD, route.replace("/dashboard", ""), "page.tsx");
    if (!existsSync(file)) continue;
    // A page at a pillar's own href is titled by the pillar ("Content") or by its sidebar sub-item ("Make"); both are nav words.
    const labels = [...new Set([SUB_COPY[route]?.label, PILLAR_COPY[route]?.label].filter((l): l is string => !!l))];
    const label = labels.join(" or ");
    const title = pageTitleLiteral(readFileSync(file, "utf8"));
    if (title === null) continue;
    it(`${route}: "${title}" vs nav "${label}"`, () => {
      if (ALLOWLIST[route]) {
        expect(ALLOWLIST[route].length).toBeGreaterThan(10);
        return;
      }
      expect(labels).toContain(title);
    });
  }

  it("the calendar's ideas and recurring pages are tabs, not routes nobody can find", () => {
    expect(existsSync(path.join(DASHBOARD, "calendar/ideas/page.tsx"))).toBe(false);
    expect(existsSync(path.join(DASHBOARD, "calendar/recurring/page.tsx"))).toBe(false);
  });

  it("reads a title that follows an icon prop", () => {
    expect(pageTitleLiteral(`export default function P() { return <PageHeader icon={<Foo className="a" />} title="Peaks" />; }`)).toBe("Peaks");
    expect(pageTitleLiteral(`export default function P() { return <PageHeader title={navLabel("x")} />; }`)).toBeNull();
  });

  it("checks at least some routes", () => {
    expect(seen.size).toBeGreaterThan(20);
  });
});
