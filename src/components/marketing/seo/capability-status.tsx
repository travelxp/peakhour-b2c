import { CircleCheck, Clock3, FlaskConical, PauseCircle } from "lucide-react";
import { KitBullets } from "@/components/concept/kit";
import type { ReleaseStatus } from "@/lib/seo/types";
import { statusMeta } from "./status-meta";

const ICON = { ok: CircleCheck, warn: FlaskConical, mute: Clock3 } as const;
const CHIP = { ok: "chip ok", warn: "chip wait", mute: "chip" } as const;

/** The Live, Beta or Coming soon chip, in the concept's chip (an icon and the word, so colour is never the only signal). */
export function StatusChip({ status, className }: { status: ReleaseStatus; className?: string }) {
  const meta = statusMeta(status);
  const Icon = status === "paused" || status === "retired" ? PauseCircle : ICON[meta.tone];
  return (
    <span className={className ? `${CHIP[meta.tone]} kit-chip ${className}` : `${CHIP[meta.tone]} kit-chip`}>
      <Icon aria-hidden strokeWidth={2.5} />
      {meta.label}
    </span>
  );
}

/**
 * A capability's status, as the registry has it, with what it does NOT do. The limits are part of the answer,
 * not fine print: a reader (or an answer engine) should get both halves.
 */
export function CapabilityStatus({
  status,
  limitations = [],
  verifiedAt,
  subject,
  className,
}: {
  status: ReleaseStatus;
  limitations?: string[];
  /** ISO date the evidence was last read. Kept as page metadata (data-verified-at), never shown as body text. */
  verifiedAt?: string;
  /** What the status is about, e.g. "WhatsApp COD confirmation on Shopify". */
  subject?: string;
  className?: string;
}) {
  const meta = statusMeta(status);
  return (
    <div className={className ? `kit-box kit-cap ${className}` : "kit-box kit-cap"} data-verified-at={verifiedAt}>
      <div className="kit-cap-r">
        <StatusChip status={status} />
        <p>
          {subject ? `${subject}: ` : ""}
          {meta.description}
        </p>
      </div>
      {limitations.length > 0 && (
        <>
          <h3 className="kit-lim-h">Limits</h3>
          <KitBullets items={limitations} />
        </>
      )}
    </div>
  );
}
