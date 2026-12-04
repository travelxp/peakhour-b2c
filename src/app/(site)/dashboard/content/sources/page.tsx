import { redirect } from "next/navigation";

/** Sources are "Citations" under Plan. A `?source=` deep link is kept. */
export default async function SourcesRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<never> {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") qs.set(k, v);
  const rest = qs.toString();
  redirect(`/dashboard/content/plan/sources${rest ? `?${rest}` : ""}`);
}
