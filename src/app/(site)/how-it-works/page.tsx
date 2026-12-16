import { notFound } from "next/navigation";
import { DaylightShell } from "@/components/marketing/seo/shell";
import { FactsCard, Frame, Bullets, ListCard } from "@/components/marketing/seo/frame";
import { Section } from "@/components/marketing/seo/section";
import { StatusChip } from "@/components/marketing/seo/capability-status";
import { KitCards, KitSteps } from "@/components/concept/kit";
import { withCatalogCta } from "@/components/marketing/seo/hub-route";
import { CONNECTS, HOW_IT_WORKS } from "@/content/pages/how-it-works";
import { CONNECTED_SIGNALS, CONTROL_SPLIT, PLATFORM_FLOW, UNDERSTANDS } from "@/lib/how-peakhour-works";
import { getPage } from "@/lib/seo/pages";
import { pageMeta } from "@/lib/seo/metadata";
import { canOpen } from "@/lib/seo/publish";

export const metadata = pageMeta("how.it.works");

/** /how-it-works: the platform logic. What each module does lives on its own page; this page is the loop around them. */
export default async function HowItWorksPage() {
  const record = getPage("how.it.works");
  if (!canOpen(record)) notFound();
  const page = await withCatalogCta(record);
  return (
    <DaylightShell>
      <Frame
        kit
        page={page}
        content={HOW_IT_WORKS}
        art={
          <FactsCard
            title="What connects today"
            facts={CONNECTS.map((c) => ({ label: c.label, value: <StatusChip status={c.status} /> }))}
          />
        }
      >
        <Section id="flow" eyebrow="The loop" title="Six steps, in this order">
          <KitSteps steps={PLATFORM_FLOW.map((s) => ({ title: s.title, body: s.description }))} />
        </Section>

        <Section id="reads" eyebrow="What it reads" title="Peakhour starts from what you already have." tone="muted">
          <Bullets items={[...UNDERSTANDS]} className="kit-bul2" />
        </Section>

        <Section
          id="examples"
          eyebrow="Examples"
          title="What one part of Peakhour learns, another can use."
          intro="These are examples, not live data. Each action stays yours."
        >
          <KitCards
            cols={3}
            items={CONNECTED_SIGNALS.map((c) => ({
              title: `${c.from} to ${c.to}`,
              body: <strong className="kit-strong">{c.signal}</strong>,
              meta: (
                <>
                  {c.connection}
                  <span className="kit-sug">{c.suggestion}</span>
                </>
              ),
            }))}
          />
        </Section>

        <Section id="control" eyebrow="Who decides" title="What it does for you, and what stays yours." tone="muted">
          <div className="kit-two">
            <ListCard title="Peakhour does" items={[...CONTROL_SPLIT.automatic]} />
            <ListCard title="You decide" items={[...CONTROL_SPLIT.yours]} />
          </div>
          <div className="kit-narrow kit-after">
            <Bullets items={["Peakhour Summit reviews growth proposals and only recommends; you approve any change."]} />
          </div>
        </Section>
      </Frame>
    </DaylightShell>
  );
}
