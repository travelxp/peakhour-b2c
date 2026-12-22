import { StartedScreen } from "@/components/growth-campaign/started-screen";

/** Opens the one shell and header itself (its title is the campaign's name). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StartedScreen id={id} />;
}
