import Link from "next/link";
import { KitBand, KitCards, KitHero } from "@/components/concept/kit";
import { ConceptRoot } from "@/components/concept/root";
import { Header } from "@/components/shared/header";
import { Footer } from "@/components/shared/footer";
import { pageMeta } from "@/lib/seo/metadata";

export const metadata = pageMeta("contact");

const CONTACT_CHANNELS = [
  {
    title: "General inquiries",
    description: "Questions about Peakhour, partnerships, or anything else.",
    email: "hello@peakhour.ai",
  },
  {
    title: "Support",
    description:
      "Need help with your account, integrations, or campaign setup?",
    email: "support@peakhour.ai",
  },
  {
    title: "Privacy and legal",
    description: "Data requests, privacy concerns, or legal matters.",
    email: "privacy@peakhour.ai",
  },
] as const;

export default function ContactPage() {
  return (
    <div className="flex min-h-screen supports-[min-height:100dvh]:min-h-dvh flex-col">
      <Header />

      <ConceptRoot className="kit-flex">
        <KitHero
          kicker="Contact"
          h1="Write to the right inbox"
          lede="Questions about Peakhour, your account or your data? Pick the address that fits and write to it."
        />

        <section aria-label="Ways to reach us" className="band kit-band">
          <div className="wrap">
            <KitCards
              cols={3}
              items={CONTACT_CHANNELS.map((channel) => ({
                title: channel.title,
                level: 2 as const,
                body: channel.description,
                meta: (
                  <a href={`mailto:${channel.email}`} className="kit-inl kit-brk">
                    {channel.email}
                  </a>
                ),
              }))}
            />
          </div>
        </section>

        <KitBand id="inbox" title="Not sure which inbox?" lede="Use General inquiries. Put what you need in the subject line so it reaches the right person." tone="tint">
          <div className="kit-try">
            <p>Ready to try Peakhour?</p>
            <Link href="/auth" className="btn pk">
              Get started
            </Link>
          </div>
        </KitBand>
      </ConceptRoot>

      <Footer />
    </div>
  );
}
