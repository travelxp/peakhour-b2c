import { redirect } from "next/navigation";

/** The QR poster is part of Presence › Reviews now (`?poster=1` is the printable sheet). The old address keeps working, with its location and network. */
export default async function ReviewPosterPage({ searchParams }: { searchParams: Promise<{ location?: string | string[]; network?: string | string[] }> }) {
  const { location, network } = await searchParams;
  const q = new URLSearchParams({ poster: "1" });
  if (typeof location === "string") q.set("location", location);
  if (typeof network === "string") q.set("network", network);
  redirect(`/dashboard/presence/reviews?${q.toString()}`);
}
