import { KitFaq } from "@/components/concept/kit";
import { faqPageLd } from "@/lib/seo/structured-data";
import { JsonLd } from "./json-ld";
import type { FaqItem } from "./content-types";

/**
 * The FAQ, in the concept look (a native <details>): every answer is in the server HTML whether the item is
 * open or not, so a crawler and find-in-page both read all of it. The first item opens. The FAQPage JSON-LD is built
 * from the same list.
 */
export function FaqSection({ faqs, id = "faq" }: { faqs: FaqItem[]; id?: string }) {
  if (faqs.length === 0) return null;
  return (
    <>
      <JsonLd data={faqPageLd(faqs)} />
      <KitFaq faqs={faqs} id={id} questionHeading />
    </>
  );
}
