/**
 * The layout contract in src/components/dashboard/page-shell.tsx, pinned.
 *
 *   1. A dashboard page.tsx's rendered root declares no frame of its own: no
 *      `max-w-*`, `mx-auto`, `container` or `p-*` (any side, any variant
 *      prefix). The dashboard layout owns padding and PageShell owns measure,
 *      so a page that re-declares either doubles or fights them.
 *   2. A page renders at most one <h1> per render path. PageHeader (and the
 *      growth-v2 PageHead, which delegates to it) IS an <h1>, so it counts.
 *   3. A page must HAVE a shell: every page.tsx either renders <PageShell>
 *      itself, is a redirect (calls redirect()/permanentRedirect() and renders
 *      no JSX), or is listed in DELEGATES below - and the component it
 *      delegates to is itself checked to render <PageShell>. Rules 1 and 2
 *      alone let a new page with no shell and no frame classes pass.
 *
 *   4. (Console redesign, rule E7) A page that renders its own <PageShell> must also render <PageHeader> (or PageHead): no hand-rolled
 *      h1 or headerless page. Pages that predate this are listed in LEGACY_NO_HEADER, which only ever shrinks (a stale entry fails).
 *      Every route of the redesign map (NEW_ROUTES) must exist and be a PageShell + PageHeader page, or a redirect.
 *
 * Read from the AST (as growth-v2-copy.test.ts does), never from text, so a
 * class named in a comment or a string that is not a className is not a hit.
 * Branches of a ternary are alternatives, not siblings: two headers in the
 * loading and loaded arms are one h1 per render.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const DASH = join(__dirname);
const SRC = join(__dirname, "..", "..", "..");

/**
 * Pages that render no shell themselves because a component owns the whole
 * route (page path under dashboard/ -> component under src/). Each component
 * is verified below to render <PageShell>, and each entry is verified to be
 * needed (the page really has no shell of its own). Add a page here only when
 * the component is the route's single root; otherwise put the shell in the
 * page.
 */
export const DELEGATES: Record<string, string> = {
  // Commerce › Orders: the screen opens the one shell; its header's words depend on which api answered.
  "commerce/orders/page.tsx": "components/commerce/orders-page.tsx",
  // Commerce › Offers › Offer results (OF-5): the screen opens the one shell and its PageHeader is the offer's name.
  "commerce/offers/[campaignId]/page.tsx": "components/commerce/offer-results.tsx",
  // Growth v2: each screen opens the one shell and PageHead is its h1.
  "growth/page.tsx": "components/growth-v2/growth-home.tsx",
  "growth/campaigns/page.tsx": "components/growth-v2/campaigns-screen.tsx",
  "growth/working/page.tsx": "components/growth-v2/working-screen.tsx",
  "growth/decisions/page.tsx": "components/growth-v2/decisions-screen.tsx",
  "growth/goals/page.tsx": "components/growth-v2/goals-screen.tsx",
  "growth/get-started/page.tsx": "components/growth-v2/setup-steps-screen.tsx",
  "growth/start/page.tsx": "components/growth-v2/first-run-screen.tsx",
  // Content channel pages (T4): ChannelPage owns the shell, the header and the Overview tab (Newsletter still).
  "content/beehiiv/page.tsx": "components/content/channel-page.tsx",
  "content/whatsapp/page.tsx": "components/whatsapp/whatsapp-overview.tsx",
  "content/whatsapp/templates/page.tsx": "components/whatsapp/message-templates-page.tsx",
  "content/whatsapp/templates/new/page.tsx": "components/whatsapp/message-editor.tsx",
  "content/whatsapp/templates/[id]/page.tsx": "components/whatsapp/message-editor.tsx",
  // Content > Channels: one shared page for LinkedIn, Instagram, Facebook, Threads and X (TikTok opens its own shell).
  "content/facebook/page.tsx": "components/content/channel-overview-page.tsx",
  "content/instagram/page.tsx": "components/content/channel-overview-page.tsx",
  "content/linkedin/page.tsx": "components/content/channel-overview-page.tsx",
  "content/threads/page.tsx": "components/content/channel-overview-page.tsx",
  "content/x/page.tsx": "components/content/channel-overview-page.tsx",
  // Growth campaign builder (L6): the title is the plan or campaign name, so the screen opens the shell and header.
  "growth/campaigns/new/plan/page.tsx": "components/growth-campaign/plan-screen.tsx",
  "growth/campaigns/[id]/page.tsx": "components/growth-campaign/campaign-edit-screen.tsx",
  "growth/campaigns/[id]/started/page.tsx": "components/growth-campaign/started-screen.tsx",
  // Peaks record: each screen opens the shared PeaksPageFrame (shell, header and tabs).
  "peaks/charges/page.tsx": "components/peaks/every-charge.tsx",
  "peaks/monthly/page.tsx": "components/peaks/monthly-summary.tsx",
  // Presence.
  "presence/page.tsx": "components/presence/presence-overview.tsx",
  "presence/listing/page.tsx": "components/presence/listing-page.tsx",
  "presence/reviews/page.tsx": "components/presence/reviews-page.tsx",
  "presence/requests/page.tsx": "components/presence/requests-page.tsx",
  "presence/setup/page.tsx": "components/presence/presence-setup-screen.tsx",
  // Studio > Make: one file holds both Make pages' frames, so each route stays a Suspense around it.
  "studio/page.tsx": "components/studio/easy/routes.tsx",
  "studio/advanced/page.tsx": "components/studio/easy/routes.tsx",
  // Website.
  "website/traffic/page.tsx": "components/website/traffic-view.tsx",
  "website/search/page.tsx": "components/website/search-view.tsx",
  "website/pages/page.tsx": "components/website/web-pages-view.tsx",
};

/**
 * Pages with their own <PageShell> that render no PageHeader yet. The page lanes of the Console redesign remove entries as they rebuild
 * these pages; never add one.
 */
export const LEGACY_NO_HEADER: string[] = [];

/** Every target route of the redesign that did not exist before F0 (MAP section C). Each must have a page.tsx. */
export const NEW_ROUTES = [
  "leads/page.tsx",
  "leads/companies/page.tsx",
  "inbox/asks/page.tsx",
  "inbox/results/page.tsx",
  "content/results/page.tsx",
  "content/plan/page.tsx",
  "content/comments/page.tsx",
  "growth/campaigns/page.tsx",
  "growth/working/page.tsx",
  "growth/campaigns/new/page.tsx",
  "growth/campaigns/audiences/page.tsx",
  "growth/campaigns/creatives/page.tsx",
  "growth/campaigns/tracking/page.tsx",
  "commerce/products/page.tsx",
  "commerce/stock/page.tsx",
  "commerce/carts/page.tsx",
  "commerce/promos/page.tsx",
  "presence/listing/page.tsx",
  "presence/reviews/page.tsx",
  "presence/requests/page.tsx",
  "website/traffic/page.tsx",
  "website/search/page.tsx",
  "website/pages/page.tsx",
  "settings/autonomy/page.tsx",
  "activity/page.tsx",
];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : f === "page.tsx" ? [p] : [];
  });

const FRAME = /^(?:[\w-]+:)*(?:max-w-\S+|mx-auto|container|p[xytblrse]?-\S+)$/;

const parse = (source: string) => ts.createSourceFile("x.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const isFn = (n: ts.Node): n is ts.FunctionLikeDeclaration =>
  ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n);

/** Return statements belonging to `fn` itself, not to a nested function. */
function returnsOf(fn: ts.Node): ts.Expression[] {
  const out: ts.Expression[] = [];
  const visit = (n: ts.Node) => {
    if (n !== fn && isFn(n)) return;
    if (ts.isReturnStatement(n) && n.expression) out.push(n.expression);
    ts.forEachChild(n, visit);
  };
  visit(fn);
  if ((ts.isArrowFunction(fn) && !ts.isBlock(fn.body)) && fn.body) out.push(fn.body as ts.Expression);
  return out;
}

const unwrap = (e: ts.Expression): ts.Expression => (ts.isParenthesizedExpression(e) ? unwrap(e.expression) : e);

/** Root JSX elements a render path can produce (through ternaries, &&, fragments). */
function rootElements(e: ts.Expression): Array<ts.JsxElement | ts.JsxSelfClosingElement> {
  const x = unwrap(e);
  if (ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x)) return [x];
  if (ts.isJsxFragment(x)) {
    return x.children.flatMap((c) =>
      ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c) ? [c] : ts.isJsxExpression(c) && c.expression ? rootElements(c.expression) : [],
    );
  }
  if (ts.isConditionalExpression(x)) return [...rootElements(x.whenTrue), ...rootElements(x.whenFalse)];
  if (ts.isBinaryExpression(x)) return [...rootElements(x.right)];
  return [];
}

const tagOf = (el: ts.JsxElement | ts.JsxSelfClosingElement) =>
  (ts.isJsxElement(el) ? el.openingElement : el).tagName.getText();

/** The static class tokens on an element's className (string, or the literals in cn(...)). */
function classTokens(el: ts.JsxElement | ts.JsxSelfClosingElement): string[] {
  const attrs = (ts.isJsxElement(el) ? el.openingElement : el).attributes.properties;
  const out: string[] = [];
  for (const a of attrs) {
    if (!ts.isJsxAttribute(a) || a.name.getText() !== "className" || !a.initializer) continue;
    const visit = (n: ts.Node) => {
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push(...n.text.split(/\s+/).filter(Boolean));
      else if (ts.isTemplateExpression(n)) out.push(...[n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(" ").split(/\s+/).filter(Boolean));
      ts.forEachChild(n, visit);
    };
    visit(a.initializer);
  }
  return out;
}

/** The function a page.tsx exports as default. */
function defaultExportFn(sf: ts.SourceFile): ts.Node | undefined {
  let named: string | undefined;
  let found: ts.Node | undefined;
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) && st.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) found = st;
    if (ts.isExportAssignment(st) && ts.isIdentifier(st.expression)) named = st.expression.text;
  }
  if (found || !named) return found;
  return sf.statements.find((s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && s.name?.text === named);
}

/** Frame classes declared on the default export's rendered root(s). */
export function ownFrameIn(source: string): string[] {
  const sf = parse(source);
  const fn = defaultExportFn(sf);
  if (!fn) return [];
  const hits: string[] = [];
  for (const r of returnsOf(fn)) {
    for (const el of rootElements(r)) {
      if (tagOf(el) === "PageShell") continue;
      for (const t of classTokens(el)) if (FRAME.test(t)) hits.push(`<${tagOf(el)}> ${t}`);
    }
  }
  return hits;
}

const HEADINGS = new Set(["h1", "PageHeader", "PageHead"]);

/** The most <h1>s any one render path of any function in the file produces. */
export function maxH1In(source: string): number {
  const sf = parse(source);
  const count = (n: ts.Node): number => {
    if (isFn(n)) return 0; // callbacks (.map) are their own render scope
    if (ts.isConditionalExpression(n)) return count(n.condition) + Math.max(count(n.whenTrue), count(n.whenFalse));
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.BarBarToken) return count(n.left) + Math.max(0, count(n.right));
    let self = 0;
    if (ts.isJsxElement(n) && HEADINGS.has(n.openingElement.tagName.getText())) self = 1;
    if (ts.isJsxSelfClosingElement(n) && HEADINGS.has(n.tagName.getText())) self = 1;
    let sum = self;
    ts.forEachChild(n, (c) => {
      sum += count(c);
    });
    return sum;
  };
  let max = 0;
  const scan = (n: ts.Node) => {
    if (isFn(n)) for (const r of returnsOf(n)) max = Math.max(max, count(r));
    ts.forEachChild(n, scan);
  };
  scan(sf);
  return max;
}

const hasJsx = (sf: ts.SourceFile, tag: string) => {
  let found = false;
  const visit = (n: ts.Node) => {
    if ((ts.isJsxElement(n) && n.openingElement.tagName.getText() === tag) || (ts.isJsxSelfClosingElement(n) && n.tagName.getText() === tag)) found = true;
    if (!found) ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
};

/** True when the file renders a page header (PageHeader, or growth-v2's PageHead which delegates to it). */
export const rendersHeader = (source: string) => {
  const sf = parse(source);
  return hasJsx(sf, "PageHeader") || hasJsx(sf, "PageHead");
};

/** True when the file renders any JSX at all. */
const rendersJsx = (sf: ts.SourceFile) => {
  let found = false;
  const visit = (n: ts.Node) => {
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) found = true;
    if (!found) ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
};

const callsRedirect = (sf: ts.SourceFile) => {
  let found = false;
  const visit = (n: ts.Node) => {
    // notFound() counts too: a page that only hands over to not-found.tsx (the
    // dashboard catch-all) renders no frame of its own, exactly like a redirect.
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && /^(redirect|permanentRedirect|notFound)$/.test(n.expression.text)) found = true;
    if (!found) ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
};

/** "shell" renders <PageShell>; "redirect" only redirects; "none" has neither. */
export function shellKind(source: string): "shell" | "redirect" | "none" {
  const sf = parse(source);
  if (hasJsx(sf, "PageShell")) return "shell";
  if (callsRedirect(sf) && !rendersJsx(sf)) return "redirect";
  return "none";
}

const PAGES = walk(DASH).map((p) => ({ file: relative(DASH, p).replace(/\\/g, "/"), source: readFileSync(p, "utf8") }));

describe("dashboard page layout contract", () => {
  it("scans the dashboard pages", () => {
    expect(PAGES.length).toBeGreaterThan(50);
  });

  it.each(PAGES.map((p) => [p.file, p.source] as const))("%s declares no frame of its own", (_f, source) => {
    expect(ownFrameIn(source)).toEqual([]);
  });

  it.each(PAGES.map((p) => [p.file, p.source] as const))("%s renders at most one h1", (_f, source) => {
    expect(maxH1In(source)).toBeLessThanOrEqual(1);
  });
});

describe("every page has a shell", () => {
  it.each(PAGES.map((p) => [p.file, p.source] as const))("%s renders PageShell, redirects, or delegates to an allowlisted shell", (file, source) => {
    const kind = shellKind(source);
    if (kind === "none") expect(DELEGATES[file], `${file} renders no <PageShell>: open one, or add it to DELEGATES with a component that does`).toBeDefined();
    else expect(DELEGATES[file], `${file} has its own shell or is a redirect; remove it from DELEGATES`).toBeUndefined();
  });

  it.each(Object.entries(DELEGATES))("%s delegates to %s, which renders PageShell", (page, component) => {
    const pageSource = readFileSync(join(DASH, page), "utf8");
    const base = component.replace(/^components\//, "@/components/").replace(/\.tsx$/, "");
    expect(pageSource, `${page} should import ${base}`).toContain(base);
    // PresenceFrame is the Presence pages' one frame: it renders PageShell and PageHeader for each of them.
    const sf = parse(readFileSync(join(SRC, component), "utf8"));
    expect(hasJsx(sf, "PageShell") || hasJsx(sf, "PresenceFrame") || hasJsx(sf, "PeaksPageFrame"), `${component} must render <PageShell>`).toBe(true);
  });

  it("the Peaks record's PeaksPageFrame renders the shell and the header", () => {
    const sf = parse(readFileSync(join(SRC, "components/peaks/record-parts.tsx"), "utf8"));
    expect([hasJsx(sf, "PageShell"), hasJsx(sf, "PageHeader")]).toEqual([true, true]);
  });
});

describe("every PageShell page has a PageHeader (Console redesign)", () => {
  it.each(PAGES.filter((p) => shellKind(p.source) === "shell").map((p) => [p.file, p.source] as const))("%s renders a PageHeader", (file, source) => {
    if (LEGACY_NO_HEADER.includes(file)) return;
    expect(rendersHeader(source), `${file} renders <PageShell> but no <PageHeader>: use the shared header`).toBe(true);
  });

  it.each(LEGACY_NO_HEADER)("%s is still headerless (else remove it from LEGACY_NO_HEADER)", (file) => {
    const page = PAGES.find((p) => p.file === file);
    expect(page, `${file} no longer exists: remove it from LEGACY_NO_HEADER`).toBeDefined();
    expect(shellKind(page!.source) === "shell" && !rendersHeader(page!.source), `${file} now has a header: remove it from LEGACY_NO_HEADER`).toBe(true);
  });

  it.each(NEW_ROUTES)("new route %s exists and uses the shared frame", (file) => {
    const page = PAGES.find((p) => p.file === file);
    expect(page, `${file} must exist so the navigation never 404s`).toBeDefined();
    const kind = shellKind(page!.source);
    if (kind === "shell") expect(rendersHeader(page!.source), `${file} needs <PageHeader>`).toBe(true);
    else expect(kind === "redirect" || DELEGATES[file] !== undefined, `${file} must render <PageShell>, redirect, or be an allowlisted delegate`).toBe(true);
  });
});

describe("the checks themselves", () => {
  const page = (body: string) => `export default function P() { return ${body}; }`;
  it("flags a root that opens its own frame", () => {
    expect(ownFrameIn(page(`<div className="mx-auto max-w-5xl p-4 md:p-6">x</div>`))).toEqual([
      "<div> mx-auto",
      "<div> max-w-5xl",
      "<div> p-4",
      "<div> md:p-6",
    ]);
    expect(ownFrameIn(page(`<div className={cn("space-y-6", "container")}>x</div>`))).toEqual(["<div> container"]);
  });
  it("flags a frame behind a ternary or a fragment", () => {
    expect(ownFrameIn(page(`a ? <div className="px-4" /> : <PageShell>x</PageShell>`))).toEqual(["<div> px-4"]);
    expect(ownFrameIn(page(`<><div className="max-w-3xl" /></>`))).toEqual(["<div> max-w-3xl"]);
  });
  it("lets a PageShell root and inner content classes through", () => {
    expect(ownFrameIn(page(`<PageShell width="wide"><div className="mx-auto max-w-sm p-4" /></PageShell>`))).toEqual([]);
    expect(ownFrameIn(page(`<div className="space-y-6">x</div>`))).toEqual([]);
  });
  it("classifies shell, redirect and neither", () => {
    expect(shellKind(page(`<PageShell>x</PageShell>`))).toBe("shell");
    expect(shellKind(`export default function P() { redirect("/x"); }`)).toBe("redirect");
    expect(shellKind(`export default async function P() { permanentRedirect("/x"); }`)).toBe("redirect");
    expect(shellKind(`export default function P() { notFound(); }`)).toBe("redirect");
    expect(shellKind(page(`<div className="space-y-6">x</div>`))).toBe("none");
    expect(shellKind(page(`<Delegated />`))).toBe("none");
    // a redirect that also renders is not a bare redirect
    expect(shellKind(`export default function P() { if (a) redirect("/x"); return <div />; }`)).toBe("none");
  });
  it("finds a header by PageHeader or PageHead only", () => {
    expect(rendersHeader(page(`<PageShell><PageHeader title="a" /></PageShell>`))).toBe(true);
    expect(rendersHeader(page(`<PageShell><PageHead title="a" /></PageShell>`))).toBe(true);
    expect(rendersHeader(page(`<PageShell><h1>a</h1></PageShell>`))).toBe(false);
  });
  it("counts two headings in one render path, not in alternative arms", () => {
    expect(maxH1In(page(`<PageShell><h1>a</h1><PageHeader title="b" /></PageShell>`))).toBe(2);
    expect(maxH1In(page(`a ? <PageShell><h1>a</h1></PageShell> : <PageShell><PageHeader title="b" /></PageShell>`))).toBe(1);
    // a callback is its own render scope: one h1 per item, never summed into the page
    expect(maxH1In(page(`<PageShell>{xs.map((x) => <h1 key={x}>{x}</h1>)}</PageShell>`))).toBe(1);
  });
});
