import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { CeilingRefusalFix } from "@/lib/ads-ceiling-refusal";

/** GM-2: the one button beside a refused create's message, to the page that fixes it (`ceilingRefusalFix`). */
export function CeilingRefusalButton({ fix }: { fix: CeilingRefusalFix }) {
  return (
    <Button asChild size="sm" variant="outline">
      <Link href={fix.href}>{fix.label}</Link>
    </Button>
  );
}
