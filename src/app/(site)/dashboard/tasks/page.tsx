import { redirect } from "next/navigation";

/** Tasks moved into Activity (Console redesign). The query (`?jobId=` from a started job) travels with the redirect. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (typeof v === "string") q.set(k, v);
    else if (Array.isArray(v)) v.forEach((x) => q.append(k, x));
  }
  const s = q.toString();
  redirect(`/dashboard/activity${s ? `?${s}` : ""}`);
}
