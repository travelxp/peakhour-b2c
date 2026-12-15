import { faqPageLd } from "@/lib/seo/structured-data";
import { JsonLd } from "./json-ld";
import type { FaqItem } from "./content-types";
import { eyebrowCls, h2Cls, sectionPad, wrap } from "./kx-styles";

/**
 * The FAQ, in the concept look (a native <details>): every answer is in the server HTML whether the item is
 * open or not, so a crawler and find-in-page both read all of it. The first item opens so the block is never a
 * wall of closed rows. Two columns from lg, so the heading does not leave a gutter of empty space beside it.
 */
export function FaqSection({ faqs, id = "faq" }: { faqs: FaqItem[]; id?: string }) {
  if (faqs.length === 0) return null;
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={`scroll-mt-20 ${sectionPad}`}>
      <JsonLd data={faqPageLd(faqs)} />
      <div className={`${wrap} grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)] lg:gap-[clamp(32px,5vw,80px)]`}>
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className={eyebrowCls}>FAQ</p>
          <h2 id={`${id}-h`} className={h2Cls}>
            Common questions
          </h2>
        </div>
        <div className="kx-faq">
          {faqs.map((f, i) => (
            <details key={f.q} open={i === 0}>
              <summary>
                <h3>{f.q}</h3>
              </summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
