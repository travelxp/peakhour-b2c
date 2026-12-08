import type { Metadata } from "next";
import { WebPagesView } from "@/components/website/web-pages-view";

export const metadata: Metadata = { title: "Web pages" };

export default function Page() {
  return <WebPagesView />;
}
