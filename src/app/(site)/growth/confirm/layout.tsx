import { QueryProvider } from "@/providers/query-provider";

/** The mandate confirm page reads with react-query and acts on the link's token, not on a session. */
export default function GrowthConfirmLayout({ children }: { children: React.ReactNode }) {
  return <QueryProvider>{children}</QueryProvider>;
}
