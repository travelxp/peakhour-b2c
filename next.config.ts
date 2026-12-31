import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { NOINDEX_HEADER, isIndexableDeployment } from "./src/lib/seo/indexable";

export const nextConfig: NextConfig = {
  poweredByHeader: false,
  // ★The WordPress plugin (1.25.0, live) and its WordPress.org page link to /privacy, which was a 404 (2026-12-29). The policy is at
  // /privacy-policy. Config redirects run before the middleware, and legal pages have no localized paths, so this one rule is enough.
  // /dpa, which the plugin also links, is left a 404 on purpose: there is no Data Processing Agreement page to send it to.
  async redirects() {
    return [{ source: "/privacy", destination: "/privacy-policy", permanent: true }];
  },
  // No images.remotePatterns, on purpose: merchant media is never sent through the Next image optimiser. See
  // src/components/shared/media-image.tsx for why (four regional Drive domains, expiring signed URLs, per-image billing).
  // A Drive share link's token is its credential and sits in the /share/<token> URL: never send it on as a Referer, from the page or
  // from anything the page loads. (The page also sets <meta name="referrer">; this is the header, which covers every response.)
  async headers() {
    return [
      { source: "/share/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      // Off Production, noindex on EVERY path. The middleware sets it too, but its matcher skips the static
      // files (/robots.txt, /sitemap.xml, public/), and for a file a header is the only way to say noindex.
      // Evaluated at build, where VERCEL_ENV is the deployment's own.
      ...(isIndexableDeployment()
        ? []
        : [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: NOINDEX_HEADER }] }]),
    ];
  },
};

// next-intl request pipeline (English-only today; see src/i18n/request.ts).
// Enables next-intl/server APIs (getLocale/getTranslations/getMessages) so
// marketing strings can be migrated to messages/ incrementally.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
