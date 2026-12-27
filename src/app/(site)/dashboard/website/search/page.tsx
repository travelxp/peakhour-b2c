import type { Metadata } from "next";
import { SearchView } from "@/components/website/search-view";

export const metadata: Metadata = { title: "Google search" };

export default function Page() {
  return <SearchView />;
}
