import { redirect } from "next/navigation";

/** Moved next to Audiences, which are built from it (Console redesign). The query string is kept. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) q.append(k, one);
  const qs = q.toString();
  redirect(`/dashboard/growth/campaigns/audiences/business${qs ? `?${qs}` : ""}`);
}
