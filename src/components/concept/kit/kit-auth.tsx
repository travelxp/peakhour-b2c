import type { ComponentProps, ReactNode, Ref } from "react";
import { AlertCircle, CheckCircle2, type LucideIcon } from "lucide-react";

/**
 * The pieces of the sign-in flow (/auth and its three companion pages) in the concept design. Frames and styles only:
 * every state, call and redirect stays in the pages. Classes are the kit's (concept.css, "Sign-in"), with no Tailwind
 * utility on any of these elements, because `.cx` class rules are unlayered and beat utilities.
 */

/** The one raised card every sign-in state sits on. */
export function KitAuthCard({ children, className, ...rest }: ComponentProps<"div">) {
  return (
    <div className={className ? `kit-auth-card ${className}` : "kit-auth-card"} {...rest}>
      {children}
    </div>
  );
}

export type KitAuthTone = "brand" | "ok" | "bad";

/**
 * The head of a card: an optional icon tile, then the page's single h1 and a line under it. `headingRef` and `tabIndex`
 * serve the sign-in card, which moves focus to its heading when the outcome changes.
 */
export function KitAuthHead({
  icon: Icon,
  tone = "brand",
  title,
  children,
  headingRef,
  tabIndex,
}: {
  icon?: LucideIcon;
  tone?: KitAuthTone;
  title: ReactNode;
  children?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  tabIndex?: number;
}) {
  return (
    <div className="kit-auth-head">
      {Icon ? (
        <span className={`kit-auth-tile kit-auth-tile-${tone}`}>
          <Icon aria-hidden width={22} height={22} strokeWidth={2.25} />
        </span>
      ) : null}
      <div className="kit-auth-head-t">
        <h1 ref={headingRef} tabIndex={tabIndex}>
          {title}
        </h1>
        {children ? <div className="kit-auth-sub">{children}</div> : null}
      </div>
    </div>
  );
}

/** A message inside a card. Pass `role="alert"` for an error, `role="status"` for a confirmation. */
export function KitNotice({ tone, children, className, ...rest }: { tone: "bad" | "ok" } & ComponentProps<"div">) {
  const Icon = tone === "bad" ? AlertCircle : CheckCircle2;
  return (
    <div className={`kit-notice kit-notice-${tone}${className ? ` ${className}` : ""}`} {...rest}>
      <Icon aria-hidden width={18} height={18} />
      <div className="kit-notice-b">{children}</div>
    </div>
  );
}
