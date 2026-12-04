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
  strategist: {
    href: "/dashboard/content/plan",
    title: "What is the content plan?",
    body: "It suggests what to post next, based on your business, your products and what your customers respond to. Ideas move across the board from idea to published.",
    next: "Press Get ideas to see the first batch.",
  },
  news: {
    href: "/dashboard/content/plan",
    title: "What is Industry news in your plan?",
    body: "Short posts about news in your industry, written in your brand's voice. Each one is backed by more than one trusted source, and nothing goes out until you approve it.",
    next: "Open a post and approve the ones you like.",
  },
  ledger: {
    href: "/dashboard/content/results",
    title: "What are Results?",
    body: "A record of everything you published through Peakhour, and how much traffic and how many sales each page brought in. Use it to spot what is worth doing again.",
    next: "Pick a time range at the top to see how you did.",
  },
  "seasonal-events": {
    href: "/dashboard/content/plan",
    title: "What are Holidays & events in your plan?",
    body: "Holidays and busy moments, such as Diwali or Black Friday, that your posts are planned around. We added the ones for your country.",
    next: "Add your own, or remove any that do not suit your business.",
  },
  sources: {
    href: "/dashboard/content/plan",
    title: "What are Content sources in your plan?",
    body: "Websites and feeds you trust. Peakhour reads them to write accurate posts, and shows where each fact came from.",
    next: "Add a site you already follow.",
  },
  "growth-rules": {
    href: "/dashboard/growth/rules",
    title: "What are Guardrails?",
    body: "The limits you set for Peakhour's growth helper: what it may do by itself, what needs your OK, and what it must never do.",
    next: "Read through them once, and change anything you are not comfortable with.",
  },
} as const satisfies Record<string, PageIntroCopy>;

export type PageIntroId = keyof typeof PAGE_INTRO_COPY;
