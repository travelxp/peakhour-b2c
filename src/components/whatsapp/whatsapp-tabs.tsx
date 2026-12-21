"use client";

import { TabsStrip } from "@/components/console/tabs-strip";
import { WA_HOME, WA_TEMPLATES } from "@/lib/wa-channel";

/** The two WhatsApp pages as one tab strip: Overview and Message templates (with how many messages there are, once known). */
export function WhatsAppTabs({ count }: { count?: number }) {
  return (
    <TabsStrip
      label="WhatsApp sections"
      pinnedTitle="WhatsApp"
      tabs={[
        { key: "overview", label: "Overview", href: WA_HOME },
        { key: "templates", label: "Message templates", href: WA_TEMPLATES, ...(count !== undefined ? { count } : {}) },
      ]}
    />
  );
}
