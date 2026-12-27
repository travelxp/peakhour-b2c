import { redirect } from "next/navigation";

/** Moved into Growth › Campaigns › Audiences (Console redesign). The query string is kept. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) q.append(k, one);
  const qs = q.toString();
  redirect(`/dashboard/growth/campaigns/audiences/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`);
}
