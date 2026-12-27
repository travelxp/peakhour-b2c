import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/p", useRouter: () => ({ replace: () => {} }), useSearchParams: () => new URLSearchParams("") }));

const { Tile, NeedsYouList, WorkLog, ConfirmAction, PriceButton, ErrorState, NotAvailableYet, StatusPill, TabsStrip, QueueSplit, Toolbar, BreakdownTable } = await import("./index");

describe("Tile", () => {
  it("a flat delta with an empty srWord says no change to nobody (a '5,000 left' line is not a change)", () => {
    const flat = renderToStaticMarkup(<Tile label="Peaks used" value="5" delta={{ value: "5,000 left this month", tone: "flat" }} />);
    expect(flat).toContain("(no change)");
    const quiet = renderToStaticMarkup(<Tile label="Peaks used" value="5" delta={{ value: "5,000 left this month", tone: "flat", srWord: "" }} />);
    expect(quiet).not.toContain("no change");
  });

  it("shows the reason, never a value, when na", () => {
    const html = renderToStaticMarkup(<Tile label="Views" value="0" na="TikTok shares views after its review" />);
    expect(html).toContain("TikTok shares views after its review");
    expect(html).not.toContain(">0<");
  });
  it("puts words beside the delta colour", () => {
    const html = renderToStaticMarkup(<Tile label="Orders" value="31" delta={{ value: "22%", tone: "bad", vs: "vs prior 28 days" }} />);
    expect(html).toContain("22% vs prior 28 days");
    expect(html).toContain("worse");
  });
});

describe("NeedsYouList", () => {
  it("an error never says nothing is waiting", () => {
    const html = renderToStaticMarkup(<NeedsYouList items={[]} status="error" onRetry={() => {}} />);
    expect(html).toContain("Couldn&#x27;t load what is waiting for you.");
    expect(html).toContain("Try again");
    expect(html).not.toContain("Nothing is waiting");
  });
  it("empty ok says so; loading shows a status", () => {
    expect(renderToStaticMarkup(<NeedsYouList items={[]} />)).toContain("Nothing is waiting on you.");
    expect(renderToStaticMarkup(<NeedsYouList items={[]} status="loading" />)).toContain('role="status"');
  });
  it("renders one verb with a price and the pillar word, and the Also waiting line with ? for unreadable", () => {
    const html = renderToStaticMarkup(
      <NeedsYouList items={[{ id: "1", title: "Draft reply", verb: "Draft", price: 12, onAction: () => {}, pillar: "inbox" }]} alsoWaiting={{ inbox: 4, leads: null, comments: 0, googleReviews: null }} />,
    );
    expect(html).toContain("· 12 Peaks");
    expect(html).toContain("Inbox");
    expect(html).toContain("Leads ?");
    expect(html).toContain("X mentions 0");
  });
});

describe("WorkLog", () => {
  it("error is not empty", () => {
    const html = renderToStaticMarkup(<WorkLog rows={[]} status="error" />);
    expect(html).toContain("Couldn&#x27;t load what Peakhour did.");
    expect(html).not.toContain("Nothing to show");
  });
});

describe("ConfirmAction typeToConfirm", () => {
  const html = (typeToConfirm: string | undefined) => renderToStaticMarkup(<ConfirmAction inline open onOpenChange={() => {}} title="Remove?" what="x" confirmLabel="Remove" typeToConfirm={typeToConfirm} onConfirm={() => {}} />);
  it("asks for the name and holds the verb until it is typed", () => {
    const h = html("Linen");
    expect(h).toContain("to confirm");
    expect(h).toMatch(/<button[^>]*disabled[^>]*>Remove<\/button>/);
  });
  it("an empty name means nothing to type", () => {
    const h = html("");
    expect(h).not.toContain("to confirm");
    expect(h).not.toMatch(/<button[^>]* disabled(=""| )[^>]*>Remove<\/button>/);
  });
});

describe("ConfirmAction inline", () => {
  it("states what, where, when it stops and the cost", () => {
    const html = renderToStaticMarkup(<ConfirmAction inline open onOpenChange={() => {}} title="Start?" what="Runs ads" where="Instagram" stops="31 Dec" cost="₹2,500 ad spend" confirmLabel="Yes, spend" onConfirm={() => {}} />);
    for (const s of ["What happens:", "Where:", "When it stops:", "Cost:", "₹2,500 ad spend", "Yes, spend", "Cancel"]) expect(html).toContain(s);
  });
  it("renders nothing when closed", () => {
    expect(renderToStaticMarkup(<ConfirmAction inline open={false} onOpenChange={() => {}} title="t" what="w" confirmLabel="Go" onConfirm={() => {}} />)).toBe("");
  });
});

describe("small parts", () => {
  it("PriceButton", () => {
    expect(renderToStaticMarkup(<PriceButton price={{ upTo: 240 }}>Make</PriceButton>)).toContain("up to 240 Peaks");
    expect(renderToStaticMarkup(<PriceButton price={0}>Check</PriceButton>)).toContain("· free");
  });
  it("ErrorState / NotAvailableYet / StatusPill", () => {
    expect(renderToStaticMarkup(<ErrorState what="orders" reason="Shopify did not answer." />)).toContain("Shopify did not answer.");
    expect(renderToStaticMarkup(<NotAvailableYet what="the weekly series" />)).toContain("Not available yet: the weekly series.");
    expect(renderToStaticMarkup(<StatusPill tone="ok">Published</StatusPill>)).toContain("Published");
  });
  it("QueueSplit strict: a link to a row that is not in the list selects nothing and never falls back to row 1", () => {
    const items = [{ id: "1" }, { id: "2" }];
    const strict = renderToStaticMarkup(<QueueSplit strict selectedKey="9" items={items} itemKey={(i) => i.id} renderItem={(i) => <b>row {i.id}</b>} renderDetail={(i) => <p>detail {i.id}</p>} renderUnlisted={(k) => <p>gone {k}</p>} />);
    expect(strict).toContain("gone 9");
    expect(strict).not.toContain("detail 1");
    expect(strict).not.toContain('aria-current="true"');
    // not strict keeps the old behaviour for pages that want it
    expect(renderToStaticMarkup(<QueueSplit selectedKey="9" items={items} itemKey={(i) => i.id} renderItem={(i) => <b>row {i.id}</b>} renderDetail={(i) => <p>detail {i.id}</p>} />)).toContain("detail 1");
    // a row a filter hides (`held`) opens from its link instead of reading as gone
    const heldSplit = renderToStaticMarkup(<QueueSplit strict selectedKey="3" held={[{ id: "3" }]} items={items} itemKey={(i) => i.id} renderItem={(i) => <b>row {i.id}</b>} renderDetail={(i) => <p>detail {i.id}</p>} renderUnlisted={(k) => <p>gone {k}</p>} />);
    expect(heldSplit).toContain("detail 3");
    expect(heldSplit).not.toContain("gone 3");
    // a listed row is still selected
    expect(renderToStaticMarkup(<QueueSplit strict selectedKey="2" items={items} itemKey={(i) => i.id} renderItem={(i) => <b>row {i.id}</b>} renderDetail={(i) => <p>detail {i.id}</p>} />)).toContain("detail 2");
  });
  it("TabsStrip marks the active tab; QueueSplit marks the first item; Toolbar and BreakdownTable render", () => {
    expect(renderToStaticMarkup(<TabsStrip tabs={[{ key: "a", label: "A" }, { key: "b", label: "B" }]} />)).toContain('aria-current="page"');
    const split = renderToStaticMarkup(<QueueSplit items={[{ id: "1" }, { id: "2" }]} itemKey={(i) => i.id} renderItem={(i) => <b>row {i.id}</b>} renderDetail={(i) => <p>detail {i.id}</p>} />);
    expect(split).toContain("detail 1");
    expect(renderToStaticMarkup(<Toolbar chips={[{ key: "a", label: "All", count: 3 }]} value="a" onChange={() => {}} />)).toContain('aria-pressed="true"');
    expect(renderToStaticMarkup(<BreakdownTable caption="By channel" columns={[{ key: "n", header: "N", numeric: true }]} rows={[{ n: 1 }]} rowKey={(r) => String(r.n)} />)).toContain("text-right");
  });
});
