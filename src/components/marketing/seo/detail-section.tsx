import Link from "next/link";
import { KitBullets, KitCards, type KitCard } from "@/components/concept/kit";
import type { DetailSectionContent } from "./content-types";
import { Section } from "./section";
import { safeHref } from "./safe-href";

/**
 * A section of a feature page that explains what the feature is made of: a few paragraphs, then named parts in a
 * grid (one column on a phone, two from 640px, then three or four from the desktop width), then what the part does not do. A server component.
 */
export function DetailSection({ section, tone = "plain" }: { section: DetailSectionContent; tone?: "plain" | "muted" }) {
  const items = section.items ?? [];
  const cards: KitCard[] = items.map((i) => ({
    title: i.title,
    body:
      i.href && i.linkLabel ? (
        <>
          {i.body}{" "}
          <Link href={safeHref(i.href)} className="kit-inl">
            {i.linkLabel}
          </Link>
        </>
      ) : (
        i.body
      ),
  }));
  return (
    <Section id={section.id} eyebrow={section.eyebrow} title={section.title} tone={tone}>
      <div className="kit-prose">
        {section.paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
      {items.length > 0 && (
        <div className="kit-after">
          <KitCards items={cards} />
        </div>
      )}
      {section.limitations && section.limitations.length > 0 && (
        <div className="kit-box kit-after kit-narrow">
          <h3 className="kit-lim-h kit-lim-first">Limits</h3>
          <KitBullets items={section.limitations} />
        </div>
      )}
    </Section>
  );
}
