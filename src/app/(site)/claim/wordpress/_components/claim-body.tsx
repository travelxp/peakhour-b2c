import Link from "next/link";
import { ticketHref } from "@/lib/support/about";
import type { ClaimCopy } from "./claim-copy";

/** A refusal's sentence, with its "Raise a ticket" link. A new tab, so the claim page stays where it is. */
export function ClaimBody({ copy }: { copy: Pick<ClaimCopy, "body" | "ticket"> }) {
  return (
    <p className="mt-1">
      {copy.body}
      {copy.ticket ? (
        <>
          <Link href={ticketHref("wp-claim")} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">
            {copy.ticket.label}
          </Link>
          {copy.ticket.after}
        </>
      ) : null}
    </p>
  );
}
