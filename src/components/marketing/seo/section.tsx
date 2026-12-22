import type { ReactNode } from "react";
import { KitBand } from "@/components/concept/kit";

/** One section: the kit's band (the shared padding, container and heading block), so no template opens a gap of its own. */
export function Section({
  id,
  eyebrow,
  title,
  intro,
  tone = "plain",
  children,
}: {
  id: string;
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
  tone?: "plain" | "muted";
  children: ReactNode;
}) {
  return (
    <KitBand id={id} eyebrow={eyebrow} title={title} lede={intro} tone={tone === "muted" ? "tint" : "day"}>
      {children}
    </KitBand>
  );
}
