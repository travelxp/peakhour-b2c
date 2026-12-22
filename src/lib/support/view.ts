import type { MerchantTab, StaffTab, TicketComment, TicketDetail, TicketListItem } from "@/lib/api/support";
import { firstName } from "@/lib/support/words";

/** The Support page's rules that need no screen: who sees which chips, the address values, the reply-time line, the thread. */

/** Owners and admins see every ticket of the business; everyone else starts on the ones they raised. */
export const seesWholeBusiness = (role: string | null | undefined): boolean => role === "owner" || role === "admin";

export const hasRaisedByMe = (role: string | null | undefined): boolean => role !== null && role !== undefined && !seesWholeBusiness(role);

export function parseMerchantTab(v: string | null | undefined, role: string | null | undefined): MerchantTab {
  if (v === "done") return "done";
  if (v === "mine" && hasRaisedByMe(role)) return "mine";
  if (v === "open") return "open";
  return hasRaisedByMe(role) ? "mine" : "open";
}

export function parseStaffTab(v: string | null | undefined): StaffTab {
  return v === "mine" || v === "waiting" || v === "done" ? v : "open";
}

/** "Meera from Peakhour is on it · usually answered within 1 working day", or what we know of it. */
export function replyLine(t: Pick<TicketDetail, "status" | "assignedFirstName" | "replyTimeLabel">): string | null {
  if (t.status === "done") return null;
  if (t.status === "waiting") return "Waiting for your answer";
  const label = t.replyTimeLabel ? `usually answered ${t.replyTimeLabel}` : null;
  if (t.assignedFirstName) return [`${t.assignedFirstName} from Peakhour is on it`, label].filter(Boolean).join(" · ");
  return label ? `We ${label.replace("usually answered", "usually answer")}` : null;
}

/** Only what the person may read, oldest first: replies, their own messages and status lines. Internal rows never show, whatever the api sent. */
export function visibleThread(comments: readonly TicketComment[] | undefined): TicketComment[] {
  return (comments ?? [])
    .filter((c) => !c.internal && (c.type === "reply" || c.type === "customer" || c.type === "line" || c.type === "status_change"))
    .slice()
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

export const isLine = (c: TicketComment): boolean => c.type === "line" || c.type === "status_change";

/** "You can open it again until 30 Dec": the date, or null when the 14 days are over (or the api sent none). */
export function reopenWindow(reopenUntil: string | undefined, now = Date.now()): { open: boolean; until: Date | null } {
  if (!reopenUntil) return { open: false, until: null };
  const until = new Date(reopenUntil);
  return { open: now <= until.getTime(), until };
}

/** A row's second line: the kind and area, plus the raiser's first name when more than one person's tickets are listed. */
/** Who wrote a comment, for the merchant: "You", the business's own person, "Meera from Peakhour", or "Peakhour" when no name came. */
export function commentByline(c: Pick<TicketComment, "mine" | "author" | "authorName">): string {
  if (c.mine) return "You";
  const name = (c.authorName ?? "").trim();
  if (c.author === "customer") return name || "Someone on your team";
  if (!name) return "Peakhour";
  return /peakhour$/i.test(name) ? name : `${name} from Peakhour`;
}

export function rowByline(t: Pick<TicketListItem, "mine" | "createdByName">, showRaiser: boolean): string | null {
  if (!showRaiser) return null;
  return t.mine ? "you" : firstName(t.createdByName, "someone");
}

/** The banner's words: the question we asked, when we know which ticket it is. */
export function waitingBannerText(waiting: number, title: string | null): string {
  if (title) return title;
  return waiting === 1 ? "A ticket is waiting for your answer." : `${waiting} tickets are waiting for your answer.`;
}
