import { SessionProviders } from "@/providers/session-providers";

/** These pages act for the signed-in person. */
export default function ClaimLayout({ children }: { children: React.ReactNode }) {
  return <SessionProviders>{children}</SessionProviders>;
}
