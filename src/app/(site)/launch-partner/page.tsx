import { headers } from "next/headers";
import "@/components/concept/concept.css";
import { LaunchFooter, LaunchPerks, LaunchSteps, LaunchTopBar } from "@/components/marketing/launch/launch-chrome";
import { LaunchPartnerForm } from "./launch-partner-form";
import { pageMeta } from "@/lib/seo/metadata";

export const metadata = pageMeta("launch.partner");

/**
 * Pre-launch "Become a Launch Partner" capture. Self-contained (no Header/
 * Footer that link into the gated app), on the Daylight palette like the
 * coming-soon teaser (shared chrome: components/marketing/launch). Reachable through the coming-soon gate because
 * /launch-partner is allowlisted in middleware (alongside the legal routes).
 *
 * Applying = joining the waitlist (waitlist_signups). Ops approves applicants
 * in the CMS (/admin/waitlist → Invite); approval is what unlocks the
 * magic-link sign-in. No email address is exposed — the funnel is
 * apply -> approve -> sign in. The interactive form lives in a client
 * component so this page stays a server component for metadata.
 */
/** Only shopify/wordpress are meaningful entry surfaces; anything else is direct. */
function normalizeSource(raw?: string): "shopify" | "wordpress" | "direct" {
  return raw === "shopify" || raw === "wordpress" ? raw : "direct";
}

/**
 * ISO-3166 alpha-2 from Vercel's edge geo header, or undefined when it's
 * absent (local dev, a non-Vercel edge) or malformed.
 *
 * Deliberately NOT the `countryFrom` shape the /pricing pages use: that one
 * falls back to the literal "DEFAULT", which is a pricing-resolver sentinel.
 * The waitlist endpoint validates `country` as /^[A-Z]{2}$/, so "DEFAULT"
 * would fail the whole signup — an omitted field is the only safe fallback.
 *
 * Read here rather than asked on the form: geography is one of the two things
 * we genuinely want from an early applicant, and it's the one we can get for
 * free. A country dropdown would cost a field and buy nothing extra.
 */
function geoCountry(header: string | null): string | undefined {
  return header && /^[A-Za-z]{2}$/.test(header) ? header.toUpperCase() : undefined;
}

export default async function LaunchPartnerPage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string }>;
}) {
  const [{ source }, h] = await Promise.all([searchParams, headers()]);
  const signupSource = normalizeSource(source);
  const country = geoCountry(h.get("x-vercel-ip-country"));
  return (
    <div className="cx kit-page">
      <a href="#main" className="skip">
        Skip to content
      </a>
      <LaunchTopBar back />
      {/* DOM order is the phone order: heading, form, perks, steps. On desktop the grid puts the form in its own
          right-hand column, spanning the three left-hand rows. */}
      <main id="main" className="band kit-band">
        <div className="wrap kit-lp">
          <div>
            <p className="kick">Launch Partner programme</p>
            <h1>Become a Launch Partner.</h1>
            <p className="kit-lede-p">
              We are taking a small group of Launch Partners before public launch. Work directly with our team, shape the roadmap, and get early
              access with hands-on setup.
            </p>
          </div>

          <div className="kit-lp-form">
            <div className="kit-lp-card">
              <LaunchPartnerForm source={signupSource} country={country} />
            </div>
          </div>

          <LaunchPerks />

          <div>
            <p className="kick kit-lp-step-h">How it works</p>
            <LaunchSteps />
          </div>
        </div>
      </main>
      <LaunchFooter />
    </div>
  );
}
