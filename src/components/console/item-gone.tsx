"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";

/**
 * The detail pane for a `?item=` link that names a row the page does not hold (dealt with, filtered out, not yours).
 * Nothing is selected, so no action can land on a different item. Pair with `<QueueSplit strict renderUnlisted=... />`.
 */
export function ItemGone({ what = "item", extra, title, text, back, onBack }: { what?: string; extra?: React.ReactNode; title?: string; text?: string; back?: { href?: string; label: string; onClick?: () => void }; onBack?: { label: string; run: () => void } }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const clear = () => {
    const p = new URLSearchParams(params?.toString() ?? "");
    p.delete("item");
    const q = p.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };
  return (
    <div role="status" data-slot="item-gone" className="rounded-lg border bg-card p-5 text-sm">
      <p className="font-medium">{title ?? `This ${what} is gone or not yours`}</p>
      <p className="mt-1 text-muted-foreground">{text ?? "It may already be dealt with, or it belongs to another business. Nothing is selected."}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {onBack ? (
          <Button type="button" size="sm" variant="outline" onClick={onBack.run}>{onBack.label}</Button>
        ) : back ? (
          <Button type="button" size="sm" variant="outline" onClick={() => (back.onClick ? back.onClick() : back.href ? router.replace(back.href) : undefined)}>{back.label}</Button>
        ) : (
          <Button type="button" size="sm" variant="outline" onClick={clear}>Back to the list</Button>
        )}
        {extra}
      </div>
    </div>
  );
}
