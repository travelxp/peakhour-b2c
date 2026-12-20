/**
 * The Drive page header's "Read my website" button and the Brand Kit tab are in different components. The button only asks; the tab, which holds the
 * website pre-fill and its review, answers. The same door as `openAddSpace`: a button imports only this file, never the tab.
 */
export const READ_WEBSITE_EVENT = "peakhour:drive-read-website";

export function askReadWebsite(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(READ_WEBSITE_EVENT));
}
