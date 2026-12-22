import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { CeilingRefusalFix } from "@/lib/ads-ceiling-refusal";

/**
 * GM-2: the one button beside a refused create's message, to the page that fixes it (`ceilingRefusalFix`).
 * NC-3: above it, the campaigns the api named as holding the budget, each linking to its channel tab of Ad campaigns.
 */
export function CeilingRefusalButton({ fix }: { fix: CeilingRefusalFix }) {
  return (
    <div className="space-y-2">
      {fix.committed && fix.committed.length > 0 ? (
        <ul aria-label="Campaigns already holding the budget" className="space-y-1 text-sm">
          {fix.committed.map((c, i) => (
            <li key={`${c.href}-${i}`}>
              <Link href={c.href} className="underline underline-offset-2">
                {c.label}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <Button asChild size="sm" variant="outline">
        <Link href={fix.href}>{fix.label}</Link>
      </Button>
    </div>
  );
}
