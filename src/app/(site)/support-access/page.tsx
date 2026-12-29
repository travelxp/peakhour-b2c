import type { Metadata } from "next";
import { AnswerLook } from "./answer-look";

/** The page behind the button of the email "Can Peakhour support look at …?" (approved 2026-12-29). ★Opening it allows nothing. It works without signing in, also for merchants who only use the Shopify app or the WordPress plugin. */
export const metadata: Metadata = { title: "Can Peakhour support look? | Peakhour.ai", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function SupportAccessPage() {
  return <AnswerLook />;
}
