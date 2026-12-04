import { redirect } from "next/navigation";

/** Moved into Growth › Campaigns › Audiences (Console redesign). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/dashboard/growth/campaigns/audiences/${encodeURIComponent(id)}`);
}
