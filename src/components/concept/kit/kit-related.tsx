import Link from "next/link";
import { safeHref } from "./safe-href";

/**
 * Two to six related links, each an anchor that says what is behind it plus a line of why. More than six reads as a link farm,
 * so the list is cut at six here; four sit two by two, so no card is left alone on a row.
 */
export function KitRelated({ links }: { links: { label: string; href: string; note?: string }[] }) {
  const shown = links.slice(0, 6);
  if (shown.length === 0) return null;
  return (
    <ul role="list" className={`kit-cards ${shown.length === 4 ? "kit-c2" : "kit-c3"} kit-span kit-rel`}>
      {shown.map((l) => (
        <li key={l.href}>
          <Link href={safeHref(l.href)} className="kit-card kit-card-link">
            <span className="kit-card-t">
              <span className="kit-card-n">{l.label}</span>
            </span>
            {l.note && <span className="kit-card-b">{l.note}</span>}
            <span className="kit-card-f">
              <span className="kit-arr" aria-hidden="true">
                →
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
