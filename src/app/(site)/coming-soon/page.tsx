import Link from "next/link";
import "@/components/concept/concept.css";
import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import { ShopifyTry } from "@/components/concept/shopify-try";
import { KitBand } from "@/components/concept/kit";
import { LaunchFooter, LaunchPerks, LaunchSteps, LaunchTopBar } from "@/components/marketing/launch/launch-chrome";

export const metadata: Metadata = {
  // Its own canonical: with none, /coming-soon is an indexable duplicate of /.
  alternates: { canonical: "/" },
  title: "Peakhour — your AI team behind every channel you sell on",
  description:
    "Peakhour answers your customers, fixes your product pages, writes in your voice and runs your growth, across your store, your website and Google. You approve what goes live. Launching soon: become a launch partner.",
};

/**
 * The pre-launch teaser, served for EVERY gated route in production while the
 * coming-soon gate is on (middleware.ts). Preview at /coming-soon, or set
 * COMING_SOON=true locally. Daylight palette (.theme-daylight), like /shopify.
 *
 * Positioning (owner 2026-10-29: "Peakhour is an engine concept"): what
 * Peakhour does for a business, behind the channels it already uses, not a
 * count of modules. Every job named here is built; the channel list names
 * integrations that exist today. The hero shows the product (the /shopify
 * sample-store demo), because a teaser with no product is the page's old flaw.
 */
const JOBS: { dot: "commerce" | "support" | "content" | "growth" | "presence"; job: string; body: string }[] = [
  {
    dot: "commerce",
    job: "Sell",
    body: "A shopping assistant that answers from your real catalogue, shelves that sell, and COD orders confirmed on WhatsApp.",
  },
  {
    dot: "support",
    job: "Answer",
    body: "Answers shoppers on your Shopify store and on WhatsApp, from your real catalogue.",
  },
  {
    dot: "content",
    job: "Publish",
    body: "Posts for LinkedIn and X, newsletters and blog articles, written in your voice.",
  },
  {
    dot: "growth",
    job: "Grow",
    body: "Ads and LinkedIn growth, with a plan you review before anything spends.",
  },
  {
    dot: "presence",
    job: "Get found",
    body: "Connect your Google Business Profile and see how people find you.",
  },
];

const CHANNELS = ["Shopify", "WhatsApp", "Google Business Profile", "LinkedIn", "X", "Beehiiv"];
const CHANNELS_SOON = ["WordPress"];

export default function ComingSoonPage() {
  return (
    <div className="cx kit-page">
      <a href="#main" className="skip">
        Skip to content
      </a>
      <LaunchTopBar />
      <main id="main">
        {/* Hero: what Peakhour does. The prefetch is off on every link: each gated URL renders this page. */}
        <section className="kit-hero" aria-labelledby="hero-h">
          <div className="wrap kit-hero-in">
            <div className="kit-hero-t">
              <p className="kit-pill">
                <i aria-hidden="true" />
                Launching soon · Launch Partner programme open
              </p>
              <h1 id="hero-h">Your AI team behind every channel you sell on.</h1>
              <p className="lede">
                Peakhour answers your shoppers, fixes your product pages, writes in your voice and plans your growth, across your store and
                Google. You approve what goes live.
              </p>
              <div className="cta kit-cta">
                <Link prefetch={false} href="/launch-partner" className="btn pk">
                  Become a Launch Partner
                  <ArrowRight aria-hidden width={16} height={16} />
                </Link>
                <a href="#what" className="btn ln">
                  See what it does
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* What it does: jobs, not a module count */}
        <KitBand id="what" eyebrow="What it does" title="The work behind a growing business, done with you.">
          <ul role="list" className="kit-jobs">
            {JOBS.map((j) => (
              <li key={j.job} data-p={j.dot}>
                <b>
                  <i aria-hidden="true" />
                  {j.job}
                </b>
                <span>{j.body}</span>
              </li>
            ))}
          </ul>
          <p className="kit-works">Works with</p>
          <ul role="list" className="kit-chans" aria-label="Works with">
            {CHANNELS.map((c) => (
              <li key={c}>{c}</li>
            ))}
            {CHANNELS_SOON.map((c) => (
              <li key={c} className="kit-soon">
                {c} · coming soon
              </li>
            ))}
          </ul>
        </KitBand>

        {/* The product, as the /shopify page shows it: a sample store, labelled as one. */}
        <section className="band paper" id="try" aria-labelledby="try-h">
          <div className="wrap">
            <p className="kick">Try it</p>
            <h2 id="try-h" style={{ marginTop: 16 }}>
              Try it on a sample store.
            </h2>
            <p className="lede">Neel &amp; Co. is a made-up womenswear brand with Peakhour switched on. Pick a job and do it yourself.</p>
            <ShopifyTry />
            <p className="sample">Sample store, sample data.</p>
          </div>
        </section>

        {/* Launch Partner: the page's one dark band */}
        <section aria-labelledby="partner-h" className="band ink">
          <div className="wrap kit-lpband">
            <div>
              <p className="kick">Launch Partner programme</p>
              <h2 id="partner-h" style={{ marginTop: 18 }}>
                Become a <em>Launch Partner.</em>
              </h2>
              <p className="kit-lede-p">We are taking a small group of Launch Partners before public launch, with our team alongside them.</p>
              <div className="kit-after">
                <LaunchPerks />
              </div>
            </div>
            <div className="kit-lpcol">
              <LaunchSteps />
              <Link prefetch={false} href="/launch-partner" className="btn pk">
                Become a Launch Partner
                <ArrowRight aria-hidden width={16} height={16} />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <LaunchFooter />
    </div>
  );
}
