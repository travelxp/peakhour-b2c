import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AlsoWaitingLine } from "@/components/console/needs-you-list";

const counts = { inbox: 2, leads: 3, comments: 4, googleReviews: 1 };

describe("AlsoWaitingLine hides queues this person does not look after", () => {
  it("skips a hidden queue instead of printing a question mark", () => {
    const html = renderToStaticMarkup(<AlsoWaitingLine alsoWaiting={{ ...counts, inbox: null, leads: null } as never} hidden={["inbox", "leads"]} />);
    expect(html).not.toContain("?");
    expect(html).not.toContain("Inbox");
    expect(html).not.toContain("Leads");
    expect(html).toContain("X mentions 4");
  });
  it("an unreadable queue that is NOT hidden still reads ?", () => {
    const html = renderToStaticMarkup(<AlsoWaitingLine alsoWaiting={{ ...counts, leads: null } as never} />);
    expect(html).toContain("?");
  });
});

describe("AlsoWaitingLine with every queue hidden", () => {
  it("draws nothing at all, not a bare 'Also waiting' heading", () => {
    const html = renderToStaticMarkup(<AlsoWaitingLine alsoWaiting={counts as never} hidden={["inbox", "leads", "comments", "googleReviews"]} />);
    expect(html).toBe("");
  });
});
