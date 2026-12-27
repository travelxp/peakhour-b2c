import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PeakhourLogo } from "@/components/shared/peakhour-logo";
import { SITE } from "@/lib/utils";
import type { Translate } from "@/i18n/types";

/**
 * The chrome the two pre-launch pages share (/coming-soon, served for every
 * gated URL in production, and /launch-partner): a top bar, the Launch Partner
 * perks and steps, and the legal footer. Both pages wrap themselves in
 * .theme-daylight (globals.css), the palette /shopify uses.
 *
 * ★SELF-CONTAINED: no Header or Footer that link into the gated app. Every
 * link is next/link with prefetch={false}: every gated URL renders the teaser,
 * so a viewport prefetch would server-render /auth and /launch-partner on each
 * view. /auth, /launch-partner and the legal routes are allowlisted by the
 * coming-soon gate in middleware.ts.
 */
/** What a launch partner gets. Each is a promise the team keeps by hand, not a feature. */
export const LAUNCH_PERKS: { title: string; body: string }[] = [
  { title: "Work directly with our team", body: "A named person on our side, and a channel to reach them." },
  { title: "Shape the roadmap", body: "Tell us what to build next for your business, and see it land." },
  { title: "Early access", body: "Use Peakhour Suite ahead of public launch." },
  { title: "Hands-on setup", body: "We connect your store and channels with you." },
];

/** The real order an application goes in: the form, ops approval in the CMS, then a magic-link sign-in. */
export const LAUNCH_STEPS: { title: string; body: string }[] = [
  { title: "Apply", body: "Your work email, and what you would like Peakhour to take off your plate." },
  { title: "We review", body: "Our team approves launch partners in small groups." },
  { title: "Sign in", body: "Approved? We email you a sign-in link. No password needed." },
];

/** The top bar with its strings resolved for the request's locale (messages: Launch, Common). */
export async function LaunchTopBar({ back = false }: { back?: boolean }) {
  const [t, commonT] = await Promise.all([getTranslations("Launch"), getTranslations("Common")]);
  return <LaunchTopBarView back={back} t={t} commonT={commonT} />;
}

/** Sync and prop-driven so the English-text test renders it without a request. */
export function LaunchTopBarView({ back = false, t, commonT }: { back?: boolean; t: Translate; commonT: Translate }) {
  return (
    <header className="wrap kit-top">
      <Link prefetch={false} href="/" className="kit-top-logo" aria-label={commonT("homeAria", { name: SITE.name })}>
        <PeakhourLogo className="kit-logo" decorative />
      </Link>
      <nav>
        {back && (
          <Link prefetch={false} href="/" className="btn sm kit-top-back">
            <ArrowLeft aria-hidden />
            {t("back")}
          </Link>
        )}
        {/* For approved launch partners: the magic-link endpoint sends a real link only to approved emails. */}
        <Link prefetch={false} href="/auth" className="btn ln sm">
          {t("signIn")}
        </Link>
      </nav>
    </header>
  );
}

/** The four perks, with a check each. Inside an ink band the `.ink` rules lift the body text. */
export function LaunchPerks() {
  return (
    <ul role="list" className="kit-perks">
      {LAUNCH_PERKS.map((p) => (
        <li key={p.title}>
          <Check aria-hidden strokeWidth={3} />
          <span>
            <b>{p.title}</b>
            <span>{p.body}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The three steps, numbered because they are a real sequence. */
export function LaunchSteps() {
  return (
    <ol role="list" className="kit-lsteps">
      {LAUNCH_STEPS.map((s, i) => (
        <li key={s.title}>
          <i aria-hidden="true">{i + 1}</i>
          <b>{s.title}</b>
          <span>{s.body}</span>
        </li>
      ))}
    </ol>
  );
}

/** The legal footer with its strings resolved for the request's locale (messages: Footer, Launch). */
export async function LaunchFooter() {
  const [footerT, t] = await Promise.all([getTranslations("Footer"), getTranslations("Launch")]);
  return <LaunchFooterView footerT={footerT} t={t} />;
}

export function LaunchFooterView({ footerT, t }: { footerT: Translate; t: Translate }) {
  return (
    <footer className="wrap kit-foot-bar">
      <nav>
        <Link prefetch={false} href="/privacy-policy">
          {footerT("privacy")}
        </Link>
        <Link prefetch={false} href="/terms">
          {footerT("terms")}
        </Link>
        <Link prefetch={false} href="/cookie-policy">
          {footerT("cookies")}
        </Link>
        <Link prefetch={false} href="/data-deletion">
          {footerT("dataDeletion")}
        </Link>
      </nav>
      <p>{t("copyright", { year: new Date().getFullYear(), legalName: SITE.company.legalName })}</p>
    </footer>
  );
}
