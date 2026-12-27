/**
 * What a "Raise a ticket" link may say the ticket is about (owner, 2026-12-27: nothing says "contact support"; a link opens the ticket form).
 * The WordPress plugin and the WordPress claim page link to /dashboard/support?raise=<kind>&about=<code>.
 * ★A CLOSED LIST. The address is written outside this app, so it carries a code and never words, a site, an email or an id.
 */
const ABOUT_TEXT: Readonly<Record<string, string>> = {
  "wp-erase": "Erasing a customer's data from my WordPress site did not finish.",
  "wp-markdowns": "My WordPress site shows no markdowns, and I expected some.",
  "wp-disconnect": "I disconnected my WordPress site and Peakhour did not confirm it.",
  "wp-store": "I can't link my store: it says it is already linked to another Peakhour account.",
  "wp-claim": "I can't add my WordPress site to my account.",
  "wp-moved": "I moved my WordPress site to a new address and Peakhour sends nothing from it.",
  "wp-reconnect": "My WordPress site asks me to reconnect, and Peakhour has no account link for its address.",
};

/** The first line for a known code; "" for anything else. */
export function aboutText(code: string | undefined): string {
  return code && Object.prototype.hasOwnProperty.call(ABOUT_TEXT, code) ? ABOUT_TEXT[code]! : "";
}

export function ticketHref(about: keyof typeof ABOUT_TEXT): string {
  return `/dashboard/support?raise=bug&about=${about}`;
}
