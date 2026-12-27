"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { OPEN_FEEDBACK_EVENT, cleanRaiseRequest } from "@/lib/dashboard-events";
import type { RaiseDialogRequest } from "./raise-ticket-dialog";

// The dialog (its form, uploads and queries) is fetched the first time someone asks for it, never with the first paint.
const RaiseTicketDialog = dynamic(() => import("./raise-ticket-dialog"), { ssr: false });

/** Mounted once in the Console header. Listens for openFeedback() and opens Raise a ticket. Costs a listener until then. */
export function RaiseTicketHost() {
  const [request, setRequest] = useState<RaiseDialogRequest | null>(null);

  useEffect(() => {
    let n = 0;
    const show = (e: Event) => {
      const detail = cleanRaiseRequest((e as CustomEvent).detail);
      n += 1;
      setRequest({ ...detail, n });
    };
    window.addEventListener(OPEN_FEEDBACK_EVENT, show);
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, show);
  }, []);

  return request ? <RaiseTicketDialog request={request} /> : null;
}
