/**
 * Copy for the "What is this page?" strips. Written for a small-business
 * owner: what the page is for, then what to do first. No product jargon.
 */
export interface PageIntroCopy {
  /** The page this strip explains. Its title must use that page's nav label
   *  (checked by dashboard-states.test.ts), so the strip and the sidebar agree. */
  href: string;
  title: string;
  body: string;
  /** The one thing to do first. */
  next: string;
}

export const PAGE_INTRO_COPY = {
  sources: {
    href: "/dashboard/content/plan",
    title: "What are Content sources in your plan?",
    body: "Websites and feeds you trust. Peakhour reads them to write accurate posts, and shows where each fact came from.",
    next: "Add a site you already follow.",
  },
} as const satisfies Record<string, PageIntroCopy>;

export type PageIntroId = keyof typeof PAGE_INTRO_COPY;
