import type { Metadata } from "next";
import { StartLook } from "./start-look";

/** Where the CMS opens "See as merchant" (approved 2026-12-29). The one-time code is after the `#`, so no server or log ever sees it. */
export const metadata: Metadata = { title: "See as merchant | Peakhour.ai", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function LookPage() {
  return <StartLook />;
}
