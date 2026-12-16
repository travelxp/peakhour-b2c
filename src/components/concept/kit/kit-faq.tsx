import { ConceptFaq } from "../faq";

/** The kit's FAQ is the concept FAQ (native details, every answer in the server HTML, the first open); an empty list draws nothing. */
export function KitFaq({
  faqs,
  id = "faq",
  kicker = "FAQ",
  title = "Common questions",
  questionHeading = false,
}: {
  faqs: { q: string; a: string }[];
  id?: string;
  kicker?: string;
  title?: string;
  questionHeading?: boolean;
}) {
  if (faqs.length === 0) return null;
  return <ConceptFaq id={id} kicker={kicker} title={title} faqs={faqs} questionHeading={questionHeading} />;
}
