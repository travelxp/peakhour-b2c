import Link from "next/link";
import { SITE } from "@/lib/utils";
import { LegalPage } from "@/components/marketing/legal/legal-page";
import { pageMeta } from "@/lib/seo/metadata";

export const metadata = pageMeta("legal.privacy");

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      lastUpdated={SITE.legalLastUpdated}>
          <section>
            <h2 id="introduction" className="text-lg font-semibold text-foreground scroll-mt-24">1. Introduction</h2>
            <p className="mt-2">
              This Privacy Policy explains how {SITE.company.legalName} (&quot;{SITE.name}&quot;,
              &quot;we&quot;, &quot;us&quot;, or &quot;our&quot;) — the companies that operate the {SITE.name}{" "}
              platform, identified below, an AI-powered marketing automation service (the
              &quot;Service&quot;) — collects, uses, discloses, and safeguards your information when
              you use our website and services.
            </p>
            <p className="mt-2">
              {SITE.name} is a product of {SITE.company.ref}, registered office at{" "}
              {SITE.company.address}. Under India&apos;s Digital Personal Data Protection Act,
              2023 (&quot;DPDP Act&quot;), that company is the &quot;Data Fiduciary&quot; that
              determines the purpose and means of processing your personal data, and it is the
              data &quot;controller&quot; for the purposes of the EU/UK General Data Protection
              Regulation (&quot;GDPR&quot;) except where the paragraph below applies.
            </p>
            <p className="mt-2">
              Outside India, {SITE.name} is marketed and provided by {SITE.companyUk.ref}, with
              its registered office at {SITE.companyUk.address}. The two companies share the
              same legal name — their country of incorporation and registration number
              distinguish them. Where the England and Wales company provides the Service to
              you, it is the GDPR &quot;controller&quot; of your personal data and your
              contracting counterparty, and in that case — and only in that case — references
              in this Policy to the company responsible for your data mean that entity.
            </p>
            <p className="mt-2">
              By accessing or using the Service, you agree to this Privacy Policy. If you do
              not agree, please do not use the Service.
            </p>
          </section>

          <section>
            <h2 id="information-we-collect" className="text-lg font-semibold text-foreground scroll-mt-24">2. Information We Collect</h2>

            <h3 id="information-you-provide" className="mt-4 font-medium text-foreground scroll-mt-24">2.1 Information You Provide</h3>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>
                <strong>Account information:</strong> name, email address, and password when
                you register for an account.
              </li>
              <li>
                <strong>Organization information:</strong> business name, website URL, industry
                type, and business details provided during onboarding.
              </li>
              <li>
                <strong>Payment information:</strong> billing details processed through our
                third-party payment providers, which vary by country. We do not store full
                credit card numbers.
              </li>
              <li>
                <strong>Content:</strong> newsletters, articles, and other content you upload
                or sync from connected platforms for AI analysis.
              </li>
            </ul>

            <h3 id="information-from-third-party-platforms" className="mt-4 font-medium text-foreground scroll-mt-24">2.2 Information from Third-Party Platforms</h3>
            <p className="mt-2">
              When you connect a third-party account, you authorize that platform — through
              its OAuth consent screen — to share specific data with us. We request only the
              permissions (&quot;scopes&quot;) needed to provide the features you enable, and we
              process that data solely to deliver the Service to you (see Section 12,
              &quot;Third-Party Platform Data &amp; Developer-Program Compliance&quot;). Depending on
              the integrations you connect, we may receive:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>
                <strong>Meta (Facebook, Instagram, Ads &amp; WhatsApp Business):</strong> your
                public profile and email; the Facebook Pages and Instagram Business accounts
                you manage, their content and engagement/insights metrics; ad accounts,
                campaigns and performance data; and, where you connect WhatsApp Business,
                your WhatsApp Business Account(s), phone numbers, message templates and
                messaging metadata — each only as authorized through Meta&apos;s OAuth and
                subject to the Meta Platform Terms and Developer Policies.
              </li>
              <li>
                <strong>X (formerly Twitter):</strong> basic profile information and the
                posts, engagement metrics and advertising data you authorize, subject to the
                X Developer Agreement and Policy.
              </li>
              <li>
                <strong>LinkedIn:</strong> basic profile information; organization/company
                page information; the Company Pages you are authorized to administer,
                including their posts and the comments, reactions and other engagement on
                those posts; Page and post analytics such as impressions, engagement,
                follower and demographic metrics; ad account details, campaign performance
                metrics, and lead generation form responses — each only as authorized
                through LinkedIn&apos;s OAuth consent screen and subject to the LinkedIn API
                Terms of Use. See Section 12.4 for how this data is used and retained.
              </li>
              <li>
                <strong>Google:</strong> where you connect Google services (e.g., analytics
                or business profiles), the account, profile and metrics data you authorize,
                handled in accordance with the Google API Services User Data Policy,
                including its Limited Use requirements.
              </li>
              <li>
                <strong>Shopify and other commerce platforms:</strong> where you connect a
                store, its profile, product catalog, inventory and published storefront
                content. Because the order permissions are part of the same install grant, we
                also receive order records from the moment your store is connected — these
                can include your shopper&apos;s name, phone number and email address, and
                the <strong>postcode and country</strong> of the order (never the street
                lines), processed on your behalf and described in{" "}
                <a href="#shopify" className="text-foreground underline">Section 12.5</a>. The
                app can also <strong>write back</strong> to your store — publishing a blog
                article you approved, or updating SEO text when you ask it to. The install
                grant also covers creating discount codes, for a markdown feature described in
                that section.
              </li>
              <li>
                <strong>Beehiiv and other publishing tools:</strong> newsletter content,
                subscriber metrics, and publication details via API integration.
              </li>
            </ul>

            <h3 id="automatically-collected-information" className="mt-4 font-medium text-foreground scroll-mt-24">2.3 Automatically Collected Information</h3>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>
                <strong>Usage data:</strong> pages visited, features used, and actions taken
                within the Service.
              </li>
              <li>
                <strong>Device information:</strong> browser type, operating system, and
                device identifiers.
              </li>
              <li>
                <strong>Cookies:</strong> we use essential cookies for authentication and
                session management. See Section 7 for details.
              </li>
            </ul>
          </section>

          <section>
            <h2 id="how-we-use-your-information" className="text-lg font-semibold text-foreground scroll-mt-24">3. How We Use Your Information</h2>
            <p className="mt-2">We use collected information to:</p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>Provide, maintain, and improve the Service.</li>
              <li>
                Process your content through AI models to generate tags, ad creatives, and
                marketing recommendations.
              </li>
              <li>Manage your advertising campaigns on connected platforms.</li>
              <li>Monitor campaign performance and apply automated optimization rules.</li>
              <li>Send transactional emails (account verification, password resets, billing receipts).</li>
              <li>Respond to your requests and provide customer support.</li>
              <li>Detect, prevent, and address fraud, abuse, or technical issues.</li>
              <li>Comply with legal obligations.</li>
            </ul>
          </section>

          <section>
            <h2 id="ai-processing" className="text-lg font-semibold text-foreground scroll-mt-24">4. AI Processing</h2>
            <p className="mt-2">
              Our Service uses artificial intelligence from third-party AI providers to analyze your content, generate ad
              creatives, and optimize campaigns. When processing your content through AI:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>
                Content may be processed by third-party AI
                providers solely for the purpose of delivering the Service to you.
              </li>
              <li>
                We do not send your content to these providers for them to train their
                models on it. Each provider handles what we send under its own API terms.
              </li>
              <li>AI-generated outputs (tags, creatives, recommendations) are stored in your account.</li>
              <li>You retain ownership of your original content and AI-generated outputs.</li>
              <li>
                <strong>LinkedIn member data is never used to train or improve any AI
                model.</strong> Data obtained through the LinkedIn APIs — including LinkedIn
                member profiles, Company Page content, comments, reactions, engagement and
                analytics — is processed only to deliver the LinkedIn features you enabled,
                in your account and for your organization. It is never used to train,
                fine-tune, evaluate or otherwise improve any AI model, and it is never
                submitted to a third-party AI provider for training purposes.
              </li>
            </ul>

            <h3 id="no-model-training" className="mt-6 font-medium text-foreground scroll-mt-24">
              4.1 We Do Not Train AI Models
            </h3>
            <p className="mt-2">
              We do not train or fine-tune AI models, and we do not use your content, your
              personal information or data from the platforms you connect to do so. This
              applies on every plan, including free trials.
            </p>

            <h3 id="benchmarks" className="mt-6 font-medium text-foreground scroll-mt-24">
              4.2 Optional Benchmarks
            </h3>
            <p className="mt-2">
              If you choose to share your results, we combine banded, de-identified figures
              with those of other businesses, so that you can compare yourself with similar
              businesses. The figures come from your store catalogue and policies, your
              published content, your search results and, where you run advertising through
              the Service, your advertising spend and results on Google, X and TikTok. Results
              from Meta (Facebook, Instagram and WhatsApp) and LinkedIn are not included, and a
              combined figure that contains them is left out. A figure is published only when at least 20
              businesses stand behind it and none of them supplies more than a quarter of
              it. These are statistics, not model training. Nothing is shared unless you opt
              in. You can withdraw at any time; we then take no new figures from you, although
              figures already combined may remain in the de-identified totals.
              Comments, messages, member profiles and your shoppers&apos; personal details are
              not part of these benchmarks.
            </p>
          </section>

          <section>
            <h2 id="how-we-share-your-information" className="text-lg font-semibold text-foreground scroll-mt-24">5. How We Share Your Information</h2>
            <p className="mt-2">We do not sell your personal information. We share information only as follows:</p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>
                <strong>Service providers (sub-processors):</strong> vetted third-party
                vendors that help us operate the Service — including cloud hosting,
                database and object storage, AI/ML model providers, payment processing,
                and transactional email delivery. These providers act on our
                instructions under written contracts (including data-processing terms and,
                where applicable, Standard Contractual Clauses) that require them to protect
                your data and use it only to provide their service to us. Our material
                sub-processors are:
                <ul className="mt-2 list-disc space-y-1 pl-6">
                  <li><strong>Vercel</strong> — application hosting and serverless compute</li>
                  <li><strong>MongoDB Atlas</strong> — database hosting, search and text embeddings (Voyage AI models)</li>
                  <li><strong>Cloudflare R2</strong> — object storage for uploaded media</li>
                  <li>
                    <strong>Vercel AI Gateway</strong> — routing to AI model providers,
                    currently <strong>Anthropic</strong>, <strong>Google</strong>,{" "}
                    <strong>OpenAI</strong>, <strong>Black Forest Labs</strong>,{" "}
                    <strong>Microsoft</strong> and <strong>Topaz Labs</strong>, for text, images
                    and voice transcription
                  </li>
                  <li><strong>ZeptoMail (Zoho)</strong> — transactional email delivery</li>
                  <li>
                    <strong>Meta (WhatsApp Business Platform)</strong> — delivering and
                    receiving WhatsApp messages where you enable that channel
                  </li>
                  <li>
                    <strong>fal</strong> — image processing for some creative features, such as
                    removing the background from a product photo
                  </li>
                  <li>
                    <strong>Tavily</strong> — web search and page extraction used by research
                    and onboarding features
                  </li>
                  <li>
                    <strong>Stripe</strong> and <strong>Razorpay</strong> — payment
                    processing. Where you buy through the Shopify App Store, Shopify
                    processes the payment instead.
                  </li>
                </ul>
                This list changes as the Service does — the AI model providers reached through
                the gateway in particular, because which model serves a given task is tuned
                continuously. Write to{" "}
                <a href={`mailto:${SITE.contactPrivacy}`} className="text-foreground underline">
                  {SITE.contactPrivacy}
                </a>{" "}
                for the current list at any time.
              </li>
              <li>
                <strong>Affiliated group companies:</strong> we share personal data with
                companies in our group where they perform part of the Service for us — most
                importantly Celebrities Management Private Limited, which holds the Meta and
                LinkedIn platform API access described in Section 12 and processes the
                associated data on our instructions under a written intra-group agreement
                incorporating the UK International Data Transfer Agreement / EU Standard
                Contractual Clauses where the transfer is a restricted one.
              </li>
              <li>
                <strong>Merchant-of-record platforms:</strong> in some countries your purchase
                is made from a third-party merchant-of-record platform that resells the Service
                (see Section 8 of our Terms of Service). Unlike a sub-processor, such a
                platform is an{" "}
                <strong>independent controller</strong> of the payment and tax data it collects
                from you, and processes it under its own privacy policy for its own billing,
                fraud-prevention and tax-compliance purposes. We receive only the transaction
                and settlement records we need to provision your subscription and keep our
                books.
              </li>
              <li>
                <strong>Connected platforms:</strong> when you authorize us to publish
                content or manage campaigns, we share the content, ad creatives, targeting
                and configuration data necessary to carry out your instructions with the
                platforms you connect (e.g., Meta, X, LinkedIn, Google). We share with each
                platform only what is needed to perform the action you requested.
              </li>
              <li>
                <strong>Legal requirements:</strong> when required by law, regulation, legal
                process, or governmental request.
              </li>
              <li>
                <strong>Business transfers:</strong> in connection with a merger, acquisition,
                or sale of assets, your information may be transferred. We will notify you
                before your data is subject to a different privacy policy.
              </li>
            </ul>
          </section>

          <section>
            <h2 id="data-security" className="text-lg font-semibold text-foreground scroll-mt-24">6. Data Security</h2>
            <p className="mt-2">
              We implement appropriate technical and organizational measures to protect your
              information, including:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>Encryption of data in transit (TLS/HTTPS) and at rest.</li>
              <li>Secure token storage for third-party platform credentials.</li>
              <li>Role-based access controls and multi-tenant data isolation.</li>
              <li>Regular security reviews and monitoring.</li>
            </ul>
            <p className="mt-2">
              No method of transmission or storage is 100% secure. While we strive to
              protect your data, we cannot guarantee absolute security.
            </p>
          </section>

          <section>
            <h2 id="cookies" className="text-lg font-semibold text-foreground scroll-mt-24">7. Cookies</h2>
            <p className="mt-2">We use the following types of cookies:</p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>
                <strong>Essential cookies:</strong> required for authentication and session
                management. These are httpOnly cookies that cannot be accessed by JavaScript.
              </li>
              <li>
                <strong>OAuth state cookies:</strong> short-lived cookies used during
                third-party platform authorization flows (e.g., LinkedIn OAuth).
              </li>
            </ul>
            <p className="mt-2">
              We do not use advertising or tracking cookies. You can configure your browser
              to block cookies, but this may prevent you from using the Service. For full
              details of the cookies we set and their purposes, see our{" "}
              <Link href="/cookie-policy" className="text-foreground underline">
                Cookie Policy
              </Link>
              .
            </p>
          </section>

          <section>
            <h2 id="data-retention" className="text-lg font-semibold text-foreground scroll-mt-24">8. Data Retention</h2>
            <p className="mt-2">
              We retain your information for as long as your account is active or as needed
              to provide the Service. Upon account deletion:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>Personal information is deleted within 30 days.</li>
              <li>Content and AI-generated data are deleted within 30 days.</li>
              <li>Third-party platform tokens are revoked and deleted immediately.</li>
              <li>
                Aggregated, anonymized data may be retained for analytics and service
                improvement.
              </li>
              <li>
                Data required for legal compliance may be retained for the legally required period.
              </li>
              <li>
                <strong>Platform Data may be subject to shorter retention periods</strong>{" "}
                required by the applicable platform&apos;s developer terms. Where a
                platform&apos;s terms impose a shorter retention or a faster deletion
                obligation than the periods above, that shorter period applies to data
                obtained from that platform&apos;s APIs. See Section 12 — and, for LinkedIn
                specifically, Section 12.4.
              </li>
            </ul>
          </section>

          <section>
            <h2 id="your-rights" className="text-lg font-semibold text-foreground scroll-mt-24">9. Your Rights</h2>
            <p className="mt-2">
              Depending on your location, you may have the following rights regarding your
              personal data:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>
                <strong>Access:</strong> request a copy of the personal data we hold about you.
              </li>
              <li>
                <strong>Correction:</strong> request correction of inaccurate or incomplete data.
              </li>
              <li>
                <strong>Deletion:</strong> request deletion of your personal data.
              </li>
              <li>
                <strong>Portability:</strong> request your data in a structured, machine-readable format.
              </li>
              <li>
                <strong>Objection:</strong> object to processing of your data for specific purposes.
              </li>
              <li>
                <strong>Withdrawal of consent:</strong> withdraw consent for data processing
                where consent is the legal basis.
              </li>
            </ul>
            <p className="mt-2">
              To exercise any of these rights, contact us at{" "}
              <a href={`mailto:${SITE.contactPrivacy}`} className="text-foreground underline">
                {SITE.contactPrivacy}
              </a>
              . We will respond within 30 days.
            </p>
          </section>

          <section>
            <h2 id="international-data-transfers" className="text-lg font-semibold text-foreground scroll-mt-24">10. International Data Transfers</h2>
            <p className="mt-2">
              Your information may be transferred to and processed in countries other than
              your country of residence. We ensure appropriate safeguards are in place for
              such transfers, including standard contractual clauses where required.
            </p>
          </section>

          <section>
            <h2 id="childrens-privacy" className="text-lg font-semibold text-foreground scroll-mt-24">11. Children&apos;s Privacy</h2>
            <p className="mt-2">
              The Service is not intended for individuals under the age of 18. We do not
              knowingly collect personal information from children. If we learn that we have
              collected data from a child, we will delete it promptly.
            </p>
          </section>

          <section>
            <h2 id="third-party-platform-data-and-developer-program-compliance" className="text-lg font-semibold text-foreground scroll-mt-24">
              12. Third-Party Platform Data &amp; Developer-Program Compliance
            </h2>
            <p className="mt-2">
              Where the Service accesses data through a third-party platform&apos;s API
              (&quot;Platform Data&quot;), we comply with that platform&apos;s developer terms and
              policies. As a general rule, we use Platform Data <strong>only</strong> to
              provide and improve the features you have enabled, we do <strong>not</strong>{" "}
              sell or rent Platform Data, we do <strong>not</strong> use it for our own
              advertising or to build independent user profiles, we retain it only for as
              long as needed to deliver the Service, and we delete it when you disconnect the
              integration, close your account, or ask us to.
            </p>

            <p className="mt-2">
              <strong>Platform API access held by an affiliated company.</strong> Access to the
              Meta developer platform (including WhatsApp Business) and the LinkedIn developer
              platform is held in the name of{" "}
              <strong>Celebrities Management Private Limited (&quot;CMPL&quot;)</strong>, an
              affiliated company within our group, which is the entity those platforms approved
              as developer and technology provider. When you connect a Meta or LinkedIn account
              you may therefore see CMPL named on the platform&apos;s authorization screen or in
              the application&apos;s developer record. CMPL makes that platform access available
              to us under a written intra-group agreement and processes the data only on our
              instructions, solely to deliver the integration you enabled. The {SITE.name}{" "}
              entity identified in Section 1 remains the controller / Data Fiduciary
              responsible for your personal data as described in this Policy, and the rights
              and contacts set out here apply to that data.
            </p>

            <h3 id="meta-platform-facebook-instagram-ads-whatsapp" className="mt-4 font-medium text-foreground scroll-mt-24">12.1 Meta Platform (Facebook, Instagram, Ads, WhatsApp)</h3>
            <p className="mt-2">
              Our use and transfer of information received from Meta APIs adheres to the{" "}
              <a href="https://developers.facebook.com/terms/" className="text-foreground underline" target="_blank" rel="noopener noreferrer">
                Meta Platform Terms
              </a>{" "}
              and Developer Policies. Meta Platform Data is used solely to provide the
              publishing, analytics, advertising and WhatsApp Business features you enable; it
              is never sold, and it is not used for any purpose other than delivering those
              features to you. Some of those features use AI, for example drafting or sending
              replies to messages, transcribing voice notes, repurposing posts and analysing
              campaign results. For these, the relevant Meta Platform Data is processed by
              the AI providers listed in Section 5, acting as our sub-processors. You may revoke our access at any time from your Meta account
              settings, and you may request deletion of data we hold via our{" "}
              <Link href="/data-deletion" className="text-foreground underline">
                Data Deletion
              </Link>{" "}
              page.
            </p>

            <h3 id="google" className="mt-4 font-medium text-foreground scroll-mt-24">12.2 Google</h3>
            <p className="mt-2">
              Where you connect Google services, our use and transfer of information received
              from Google APIs adheres to the{" "}
              <a href="https://developers.google.com/terms/api-services-user-data-policy" className="text-foreground underline" target="_blank" rel="noopener noreferrer">
                Google API Services User Data Policy
              </a>
              , including its <strong>Limited Use</strong> requirements. We do not transfer or
              use Google user data for serving advertisements, we do not sell it, and we do not
              allow humans to read it except as expressly permitted (e.g., with your consent,
              for security, or to comply with law).
            </p>

            <h3 id="x-formerly-twitter" className="mt-4 font-medium text-foreground scroll-mt-24">12.3 X (formerly Twitter)</h3>
            <p className="mt-2">
              Our access to and use of X content and data complies with the X Developer
              Agreement and Policy. We use X data only to provide the features you enable and
              cease using, and delete, such data when you revoke access or as required by X.
            </p>

            <h3 id="linkedin" className="mt-4 font-medium text-foreground scroll-mt-24">12.4 LinkedIn</h3>
            <p className="mt-2">
              Our use of LinkedIn data complies with the{" "}
              <a href="https://legal.linkedin.com/api-terms-of-use" className="text-foreground underline" target="_blank" rel="noopener noreferrer">
                LinkedIn API Terms of Use
              </a>{" "}
              and the LinkedIn Developer Program policies, and is limited to the authorized
              purposes for which you connected your LinkedIn account.
            </p>
            <p className="mt-2">
              <strong>Community management.</strong> Where you connect LinkedIn, the Service
              lets an authorized business manage the LinkedIn <strong>Company Pages it
              administers</strong> from within {SITE.name}. Specifically, and only for Pages
              on which the connecting member holds an administrator role granted by your
              organization, we use the LinkedIn APIs on your instruction to:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>publish, schedule, edit and delete posts on your Company Page;</li>
              <li>
                read Page and post analytics — impressions, engagement, clicks, follower
                counts and the aggregate follower/viewer demographics LinkedIn provides — and
                present them to you in reports and dashboards;
              </li>
              <li>
                monitor the comments and reactions on your Page&apos;s posts, so that your
                team sees new activity in one place; and
              </li>
              <li>
                reply to, moderate and delete comments on your own Page&apos;s posts, as your
                organization&apos;s authorized representative.
              </li>
            </ul>
            <p className="mt-2">
              To do this we receive and store the LinkedIn content and engagement data
              described in Section 2.2 — including your Page&apos;s posts and the comments
              and reactions on them, which contain the commenting member&apos;s name, public
              profile headline, profile picture and profile link. That data is shown only to
              the users of your {SITE.name} account who are authorized to manage that Page.
            </p>
            <p className="mt-2">
              <strong>What we do not do with LinkedIn data.</strong> LinkedIn member and
              community data is used solely to deliver the community management features
              above. We do <strong>not</strong>:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>sell, rent, license or otherwise share it with any third party;</li>
              <li>
                use it for advertising or ad targeting — including creating, enriching or
                syncing custom, matched or lookalike audiences;
              </li>
              <li>
                treat members who engage with your Page as leads, or add them to lead lists,
                outreach sequences or prospecting tools;
              </li>
              <li>
                export it into, or use it to enrich, a CRM or any other contact, marketing or
                data-broker database;
              </li>
              <li>
                build independent profiles of LinkedIn members, or combine LinkedIn data with
                data from other sources to profile, score, segment or track individuals for
                any purpose unrelated to managing your Page; or
              </li>
              <li>
                use it to train, fine-tune or improve any AI model, whether ours or a third
                party&apos;s — see Sections 4 and 4.1.
              </li>
            </ul>
            <p className="mt-2">
              <strong>Retention and deletion.</strong> We keep LinkedIn Platform Data only for
              as long as it is needed to provide the features you enabled, and no longer than
              the LinkedIn API Terms of Use and Developer Program policies permit; where those
              terms require a shorter retention period than the general periods in Section 8,
              the shorter period applies. We refresh stored LinkedIn content and engagement
              data against LinkedIn so that our copy reflects the current state, and where
              content is edited or deleted on LinkedIn we reflect that change or delete our
              copy. We delete the LinkedIn data we hold — and revoke the stored access tokens
              — when you disconnect the LinkedIn integration, when you close your{" "}
              {SITE.name} account, when LinkedIn instructs us to, or when you ask us to at{" "}
              <a href={`mailto:${SITE.contactPrivacy}`} className="text-foreground underline">
                {SITE.contactPrivacy}
              </a>
              . You can revoke our access at any time from your LinkedIn account&apos;s
              permitted-services settings.
            </p>

            <h3 id="shopify" className="mt-4 font-medium text-foreground scroll-mt-24">12.5 Shopify</h3>
            <p className="mt-2">
              If you install our Shopify app, we access data from your Shopify store through
              the Shopify Admin API under the permissions you grant at install, and our use of
              it complies with the{" "}
              <a href="https://www.shopify.com/legal/api-terms" className="text-foreground underline" target="_blank" rel="noopener noreferrer">
                Shopify API Terms of Service
              </a>{" "}
              and the Shopify Protected Customer Data requirements.
            </p>
            <p className="mt-2">
              <strong>What we access.</strong> Your store profile, product catalog,
              inventory, and published storefront content such as pages and blog posts. Those
              catalog permissions contain no personal data about your shoppers. Separately,
              the app requests the <strong>protected customer data</strong> permissions that
              order-based features need — order records, and the customer name, phone number,
              email address, the <strong>postcode and country</strong> of the order&apos;s
              delivery and billing addresses, and whether that shopper has{" "}
              <strong>opted in or out of marketing</strong> by email and by SMS, as recorded on
              their Shopify customer account. Shopify reviews and approves those permissions.
              You grant them <strong>when you install the app</strong>, together with the
              catalog permissions and in the same prompt — they are not a separate, later
              opt-in. (If your store was connected before we added a permission, Shopify asks
              you to approve the addition the next time you open the app, and the features that
              need it do not run until you do.) Once your store is connected we sync your
              orders, so the fields listed here reach us from that point, whether or not you
              have switched on a feature that uses them.
            </p>
            <p className="mt-2">
              <strong>What we write back to your store.</strong> With your permission the app
              does not only read — it can <strong>publish and edit content on your live
              storefront</strong> on your instruction: creating a blog article you composed and
              approved in {SITE.name}, and updating the SEO title and description on a blog
              post, page or product when you press Fix. The install grant also includes
              permission to create <strong>discount codes</strong>, for a markdown feature you
              approve item by item. These writes are made with the permissions you granted at
              install, only to the store you connected, and only when you ask for them — we do
              not publish or change anything on a schedule you did not set. Content we publish
              is content you reviewed. Nothing we write contains your shoppers&apos; personal
              data.
            </p>
            <p className="mt-2">
              <strong>What order-based features use.</strong> Features such as
              cash-on-delivery confirmation and delivery-area analysis use your{" "}
              <strong>order records</strong> — line items, quantities, totals, currency,
              dates, whether the order is cash-on-delivery, the order&apos;s status including
              returns and cancellations, and the postcode and country on it. Switching a
              feature on changes what we <strong>do</strong> with that data, not whether we
              receive it: the permissions are granted at install and the order sync follows
              from the connection itself.
            </p>
            <p className="mt-2">
              <strong>How far back we look.</strong> Shopify has approved Peakhour to read
              your store&apos;s <strong>full order history</strong>, not only the most recent
              60 days. Each store confirms this permission when it installs or updates the
              app; until your store has confirmed it, Shopify limits us to your last 60 days
              of orders, and the app tells you so.
            </p>
            <p className="mt-2">
              We use older orders for three purposes only.{" "}
              <strong>Merchandising:</strong> from older orders we read line items, dates and
              order status (never the shopper&apos;s name, phone number, email address or
              postcode) to tell seasonal patterns from real changes in demand, and slow-moving
              stock from stock that has stopped selling. <strong>Order status:</strong> when a
              signed-in shopper asks the storefront assistant about their own order, we look up
              that shopper&apos;s orders of any age and show the status, delivery estimate and
              tracking to that shopper only. The reply is kept only as part of the
              conversation, which is deleted 180 days after its last message, and it is never
              used for advertising, sale or profiling. <strong>Customer support:</strong> when
              someone on your team opens a conversation in the Peakhour Inbox, we show that
              customer&apos;s orders with your store, of any age, so the person answering knows
              the customer&apos;s history. This is shown only to your team, inside your own
              Peakhour account, and is never used for advertising, sale or profiling.
            </p>
            <p className="mt-2">
              <strong>Your customers&apos; data, and our role.</strong> An order record can
              include your customer&apos;s <strong>name, phone number, email address, and the
              postcode and country</strong> of the delivery or billing address, and a contact
              phone number recorded on it. We do <strong>not</strong> receive street lines,
              building names or anything else that identifies a specific address — our request
              asks Shopify for the postcode, the country and the phone, and nothing more of
              either address block. We process
              those <strong>on your behalf and on your instructions</strong>: for your
              shoppers&apos; personal data you are the controller / Data Fiduciary and we act
              as your processor. We use it only to deliver the features you switched on — for
              example, sending a cash-on-delivery confirmation about that order. We do not sell
              it, we do not use it for our own advertising, we do not build independent
              profiles of your shoppers, and we do not use it to train AI models.
            </p>
            <p className="mt-2">
              <strong>Why we need the postcode, and what we do with it.</strong> We use the
              postcode and country on an order for <strong>delivery-area analysis</strong>:
              aggregating your orders, returns and cancellations by postcode area and country
              so that you can see where your demand and your returns are concentrated, and use
              those patterns to plan your marketing, targeting and merchandising. The analysis
              is about <strong>places, not people</strong> — it is presented to you as counts
              and trends per area, never as a list of shoppers. The postcode is also used,
              where a feature you enabled needs it, to deliver that feature for the order it
              belongs to. We do not use it for our own advertising, we do not sell or share it,
              and we do not use it to train AI models.
            </p>
            <p className="mt-2">
              <strong>What we deliberately do not take.</strong> We never receive your
              shoppers&apos; <strong>payment details</strong> — Shopify does not expose card or
              bank information to apps, and we do not ask for it. We ask for the narrowest
              permissions the features need, and we request protected customer data only for the
              features described here.
            </p>
            <p className="mt-2">
              <strong>How long we keep it.</strong> The copy of a shopper&apos;s name, phone
              number, email address and <strong>postcode</strong> that sits{" "}
              <strong>on each order</strong> is <strong>erased after 90 days</strong> — the
              purpose it serves, such as confirming that order, is measured in days rather than
              years. What survives that window is the order&apos;s <strong>country</strong> and
              a <strong>one-way scrambled form of the postcode</strong>, which lets us keep
              matching orders from the same delivery area without holding the postcode itself.
              It cannot be turned back into an address and it names no shopper. The rest of the
              order record is retained as your business data, because it is what makes
              inventory, seasonality, delivery-area and merchandising analysis work; it carries
              no shopper contact details once that window has passed. It also keeps a{" "}
              <strong>pseudonymous reference</strong> — a one-way scrambled value derived from
              the phone number — so that a later deletion request can still find every order
              belonging to that shopper. It is not readable as a phone number and is not used
              to contact anyone.
            </p>
            <p className="mt-2">
              Separately, we keep one <strong>customer record per shopper</strong> holding their
              name, phone number and email address, so that repeat orders are recognised as the
              same person and
              so you can still reach a customer about an order placed months ago. That record is
              kept for as long as your store stays connected. When the shopper asks you to
              delete their data, when the store is redacted after you uninstall the app, or when
              you close your {SITE.name} account — whichever happens first — we remove the
              identifying details from it (name, phone, email) and keep only the pseudonymous
              reference described above, so that the same erasure can still be applied to
              anything that arrives afterwards. It is not on a 90-day timer.
            </p>
            <p className="mt-2">
              <strong>Deletion requests.</strong> We support Shopify&apos;s mandatory privacy
              webhooks. When a shopper asks you to delete their data, Shopify notifies us and we
              erase the personal details we received from Shopify about them — the name, phone,
              email and postcode on their orders, including the scrambled form of the postcode
              described above, and the customer record. Where we can identify the same shopper
              on another channel of yours — for example a WhatsApp conversation reachable at the
              same phone number — that contact and its messages are erased too, so a deletion
              request is not answered only within Shopify. If you
              uninstall the app,
              Shopify sends us a shop-redaction notice about <strong>48 hours later</strong>, and
              that is when we erase the store data we hold; the delay is Shopify&apos;s, and it
              exists so that reinstalling within that window does not cost you your history.
            </p>
            <p className="mt-2">
              <strong>The one thing an erasure deliberately keeps.</strong> If a shopper has{" "}
              <strong>opted out</strong> of marketing, we keep that opt-out — and nothing else —
              after erasing everything described above. It is stored as a one-way scrambled
              value with no name, phone number or email attached, so it cannot be used to
              identify or contact anyone; it exists only so that we can recognise a
              &quot;no&quot; if the same shopper reappears. Erasing it would mean forgetting
              that someone asked not to be messaged, and then messaging them. Retaining the
              minimum needed to honour an objection is a recognised exception to erasure, and
              holding it in this form is what keeps it minimal. When you close your account
              entirely, it goes too. You can ask us to erase anything we hold at{" "}
              <a href={`mailto:${SITE.contactPrivacy}`} className="text-foreground underline">
                {SITE.contactPrivacy}
              </a>
              .
            </p>

            <h3 id="microsoft-and-other-providers" className="mt-4 font-medium text-foreground scroll-mt-24">12.6 Microsoft and other providers</h3>
            <p className="mt-2">
              Where you connect Microsoft or other third-party services, we comply with the
              applicable provider&apos;s API terms and use the data only to deliver the features
              you have enabled.
            </p>

            <h3 id="revoking-access" className="mt-4 font-medium text-foreground scroll-mt-24">12.7 Revoking access</h3>
            <p className="mt-2">
              You can disconnect any integration at any time from your account settings or
              from the relevant platform&apos;s app/connected-apps settings. On disconnection we
              revoke the stored access tokens and stop accessing that platform&apos;s data.
            </p>

            <h3 id="wordpress-and-woocommerce" className="mt-4 font-medium text-foreground scroll-mt-24">12.8 WordPress and WooCommerce</h3>
            <p className="mt-2">
              If you install our plugin on a WordPress website and press Connect, your site
              sends us data as described here. A new site sends nothing before that. This
              describes the current version of the plugin.
            </p>
            <p className="mt-2">
              <strong>What a connected site sends by itself.</strong> Your site address, the
              administrator&apos;s email address and software version numbers; a map of your
              published posts and pages (addresses, titles, headings, links, word counts and
              dates, but not the body text); a summary of how your content is organised and how
              the site is set up; details that help us suggest which business the site belongs
              to, such as its name, languages, time zone and the other websites your home page
              and menus link to; changes of address, so that old links can redirect; notice
              that a post or page is no longer public; and whether a draft we wrote was
              published or discarded.
            </p>
            <p className="mt-2">
              <strong>What is sent only when you switch something on or use it.</strong> The
              text of your published posts and pages, through a switch that is off until you
              turn it on (drafts, private and password-protected posts are not sent by it); a
              draft, page or product when you use a tool on it; what you enter on a {SITE.name}{" "}
              screen in your site; and enquiries from the contact forms you switch on (name,
              email address, phone number, message and page address). The {SITE.name} site tag
              and product suggestion counts report what visitors do, such as pages or products
              viewed and orders completed, under a random identifier and only for visitors who
              have agreed to analytics. A LinkedIn Insight Tag that you choose to add loads
              only for visitors who have agreed to advertising.
            </p>
            <p className="mt-2">
              <strong>WooCommerce.</strong> We receive your products, orders and reviews only
              after you press Enable Commerce. The plugin then creates a WooCommerce API key
              that can read and change your store. Reviews come with the reviewer&apos;s name,
              and orders with the customer&apos;s details: name, email address, phone number,
              postcode, state or region and country, never the street address or city. We write to your site only what you
              ask for, approve or schedule, such as posts, pages and images, search titles and
              descriptions, product text, sale prices, review replies and your policy pages.
              We also set up order updates from your store. We do not change your orders or
              customer records.
            </p>
            <p className="mt-2">
              <strong>Storefront assistant.</strong> Where you add the assistant, we receive
              what a visitor types, answer it using AI and keep the conversation, which is
              deleted 180 days after its last message unless it is under a legal hold. For a
              signed-in shopper we also receive their account number on your store and a
              scrambled copy of their email address, which we do not keep, so that we can
              answer questions about their own recent orders; a coded reference to the account
              stays with the conversation. A visitor may also leave an email address for your
              team to reply to. The plugin does not send us the visitor&apos;s name, IP address
              or browser details with these messages; on a site used alongside a Shopify store
              it may send a code derived from the IP address, which we cannot turn back into the
              address, to limit how many messages are sent.
            </p>
            <p className="mt-2">
              <strong>Ad click identifiers and reporting a sale.</strong> Only where a visitor
              has consented to marketing cookies, the plugin keeps the click identifier from a
              Meta, Google, TikTok, LinkedIn or X advertisement in a cookie on your site for up
              to 90 days and adds it to the order that visitor places. Where you have chosen a
              Meta dataset, a Google conversion action or a TikTok pixel in {SITE.name}, we
              report the sale to that company using the click identifier (for Meta, also the
              time of the click), the order&apos;s
              value, currency and time, an order reference, your store&apos;s address and a
              scrambled form of the country, as each platform requires. We do not include the
              shopper&apos;s name, email address or phone number.
            </p>
            <p className="mt-2">
              <strong>Your customers&apos; data, and keeping it.</strong> For your
              shoppers&apos; personal data you are the controller / Data Fiduciary and we act as
              your processor; we do not use it to train AI models. The contact details,
              postcode and click identifiers held on each order are erased after 90 days, while
              a customer record is kept so that repeat orders are recognised. When you run
              WordPress&apos;s Erase Personal Data tool for a shopper, we are told and erase
              their details.
            </p>
            <p className="mt-2">
              <strong>Disconnecting.</strong> Pressing Disconnect removes the copies of your
              posts and pages that we can match to your site and, if it is your business&apos;s
              only site, its redirect rules and the brand voice learned from it. The plugin also
              removes the WooCommerce API key it created. Unlike the general rule at the start
              of this Section, products, orders, customer records, drafts and other data stay in
              your {SITE.name} account until you close the account (Section 8) or ask us to
              delete them.
            </p>
            <p className="mt-2">
              If you sell on Shopify and your website runs on WordPress, you connect both to one{" "}
              {SITE.name} account; no second account or second plan is needed.
            </p>
          </section>

          <section>
            <h2 id="legal-bases-for-processing-eea-uk" className="text-lg font-semibold text-foreground scroll-mt-24">13. Legal Bases for Processing (EEA / UK)</h2>
            <p className="mt-2">
              If you are in the European Economic Area or the United Kingdom, we process your
              personal data on one or more of the following legal bases under the GDPR:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-6">
              <li>
                <strong>Performance of a contract</strong> (Art. 6(1)(b)) — to create and
                operate your account and provide the Service you request.
              </li>
              <li>
                <strong>Legitimate interests</strong> (Art. 6(1)(f)) — to secure, maintain,
                analyze and improve the Service, prevent fraud and abuse, and communicate with
                you about the Service, balanced against your rights and freedoms.
              </li>
              <li>
                <strong>Consent</strong> (Art. 6(1)(a)) — where we rely on your consent (for
                example, certain optional integrations or communications); you may withdraw it
                at any time without affecting prior processing.
              </li>
              <li>
                <strong>Legal obligation</strong> (Art. 6(1)(c)) — to comply with applicable
                law, tax and accounting requirements, and lawful requests.
              </li>
            </ul>
          </section>

          <section>
            <h2 id="region-specific-privacy-rights" className="text-lg font-semibold text-foreground scroll-mt-24">14. Region-Specific Privacy Rights</h2>

            <h3 id="european-economic-area-and-united-kingdom-gdpr" className="mt-4 font-medium text-foreground scroll-mt-24">14.1 European Economic Area &amp; United Kingdom (GDPR)</h3>
            <p className="mt-2">
              In addition to the rights in Section 9, you have the right to lodge a complaint
              with your local supervisory authority (in the UK, the Information
              Commissioner&apos;s Office). Where processing is based on consent or contract and is
              carried out by automated means, you also have the right to data portability.
            </p>

            <h3 id="california-ccpa-cpra" className="mt-4 font-medium text-foreground scroll-mt-24">14.2 California (CCPA / CPRA)</h3>
            <p className="mt-2">
              If you are a California resident, you have the right to know what personal
              information we collect and how we use and disclose it, to request access and
              deletion, to correct inaccurate information, and to be free from discrimination
              for exercising these rights. You may use an authorized agent to submit requests.
            </p>
            <p className="mt-2">
              <strong>
                We do not &quot;sell&quot; or &quot;share&quot; your personal information as those terms are
                defined under the CCPA/CPRA,
              </strong>{" "}
              and we have not done so in the preceding twelve months.
            </p>

            <h3 id="india-dpdp-act-2023" className="mt-4 font-medium text-foreground scroll-mt-24">14.3 India (DPDP Act, 2023)</h3>
            <p className="mt-2">
              If you are in India, you have the right to access a summary of your personal data
              and our processing, to correction and erasure of your data, to nominate another
              person to exercise your rights in the event of death or incapacity, and to
              readily-available grievance redressal (see Section 15). Where we process your
              data on the basis of consent, you may withdraw that consent at any time with
              effect going forward. If you remain dissatisfied after contacting our Grievance
              Officer, you may approach the Data Protection Board of India.
            </p>
          </section>

          <section>
            <h2 id="grievance-redressal-india" className="text-lg font-semibold text-foreground scroll-mt-24">15. Grievance Redressal (India)</h2>
            <p className="mt-2">
              In accordance with the DPDP Act, 2023 and applicable Information Technology
              rules, {SITE.company.legalName} has appointed a Grievance Officer to address
              questions or complaints about this Privacy Policy and the processing of your
              personal data:
            </p>
            <p className="mt-2">
              {SITE.grievanceOfficer.name}, {SITE.company.legalName}
              <br />
              {SITE.company.address}
              <br />
              Email:{" "}
              <a href={`mailto:${SITE.grievanceOfficer.email}`} className="text-foreground underline">
                {SITE.grievanceOfficer.email}
              </a>
            </p>
            <p className="mt-2">
              We will acknowledge grievances promptly and aim to resolve them within the
              timeframes required by applicable law.
            </p>
          </section>

          <section>
            <h2 id="governing-law-and-jurisdiction" className="text-lg font-semibold text-foreground scroll-mt-24">16. Governing Law &amp; Jurisdiction</h2>
            <p className="mt-2">
              This Privacy Policy and any dispute arising out of or relating to it or the
              processing of your personal data are governed by the laws of India, and the
              courts at Mumbai, Maharashtra shall have exclusive jurisdiction, without
              prejudice to any mandatory data-protection or consumer rights available to you
              under the laws of your country of residence.
            </p>
          </section>

          <section>
            <h2 id="changes-to-this-policy" className="text-lg font-semibold text-foreground scroll-mt-24">17. Changes to This Policy</h2>
            <p className="mt-2">
              We may update this Privacy Policy from time to time. We will notify you of
              material changes by posting the new policy on this page and updating the
              &quot;Last updated&quot; date. Your continued use of the Service after changes
              constitutes acceptance of the updated policy.
            </p>
          </section>

          <section>
            <h2 id="contact-us" className="text-lg font-semibold text-foreground scroll-mt-24">18. Contact Us</h2>
            <p className="mt-2">
              If you have questions about this Privacy Policy or our data practices, contact:
            </p>
            <p className="mt-2">
              <strong>India:</strong> {SITE.company.ref}
              <br />
              {SITE.company.address}
            </p>
            <p className="mt-2">
              <strong>Outside India:</strong> {SITE.companyUk.ref}
              <br />
              {SITE.companyUk.address}
            </p>
            <p className="mt-2">
              Privacy:{" "}
              <a href={`mailto:${SITE.contactPrivacy}`} className="text-foreground underline">
                {SITE.contactPrivacy}
              </a>
              <br />
              Grievance Officer (India):{" "}
              <a href={`mailto:${SITE.grievanceOfficer.email}`} className="text-foreground underline">
                {SITE.grievanceOfficer.email}
              </a>
            </p>
          </section>
    </LegalPage>
  );
}
