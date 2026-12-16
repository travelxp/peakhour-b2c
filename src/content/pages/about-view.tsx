import Link from "next/link";
import type { PageRecord } from "@/lib/seo/types";
import { KitCards } from "@/components/concept/kit";
import { Frame } from "@/components/marketing/seo/frame";
import { Section } from "@/components/marketing/seo/section";
import { ABOUT, ABOUT_COMPANIES, ABOUT_CONTACTS, ABOUT_MARKETS, ABOUT_PILLARS } from "./about";
import { pathFor } from "@/lib/seo/resolve";

/** The organization entity page (Bible 11.2). Built from the concept kit; company facts come from SITE; the market list is the owner's. */
export function AboutView({ page }: { page: PageRecord }) {
  return (
    <Frame kit page={page} content={ABOUT}>
      <Section id="what" eyebrow="What Peakhour is" title="What Peakhour does">
        <KitCards items={ABOUT_PILLARS.map((p) => ({ title: p.name, body: p.body, href: p.href }))} />
        <p className="kit-prose kit-after">
          <b className="kit-strong">Where Peakhour works:</b> {ABOUT_MARKETS.slice(0, -1).join(", ")} and {ABOUT_MARKETS.at(-1)}.
        </p>
      </Section>
      <Section id="company" eyebrow="The company" title="Who runs Peakhour">
        <KitCards cols={2} items={ABOUT_COMPANIES.map((c) => ({ title: c.region, body: <strong className="kit-strong">{c.ref}</strong>, meta: c.address }))} />
        <p className="kit-foot kit-after">
          The two companies share one legal name; their country of incorporation and registration number tell them apart. Our{" "}
          <Link href={pathFor("legal.terms")}>Terms of Service</Link> and <Link href={pathFor("legal.privacy")}>Privacy Policy</Link> say which one
          you contract with.
        </p>
      </Section>
      <Section id="contact" eyebrow="Contact" title="How to reach us." tone="muted">
        <KitCards
          cols={2}
          items={ABOUT_CONTACTS.map((c) => ({
            title: c.label,
            body: (
              <a href={`mailto:${c.email}`} className="kit-inl">
                {c.email}
              </a>
            ),
          }))}
        />
        <p className="kit-foot kit-after">
          More ways to get in touch are on the <Link href={pathFor("contact")}>contact page</Link>.
        </p>
      </Section>
    </Frame>
  );
}
