import { FirstRunScreen } from "@/components/growth-v2/first-run-screen";
import { wantMoreParam } from "@/lib/growth-home";

export default async function GrowthStartPage({ searchParams }: { searchParams: Promise<{ want?: string | string[] }> }) {
  const { want } = await searchParams;
  return <FirstRunScreen initialWant={wantMoreParam(want)} />;
}
