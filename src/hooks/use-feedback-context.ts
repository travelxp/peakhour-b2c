"use client";

import { crumbFor, NAV_GROUPS } from "@/lib/dashboard-nav";

/** Dashboard segment -> the Console area a ticket is filed under (the api's `module` values). */
const MODULE_MAP: Record<string, { module: string; entityType?: string }> = {
  overview: { module: "home" },
  inbox: { module: "inbox", entityType: "conversation" },
  leads: { module: "leads", entityType: "lead" },
  content: { module: "content", entityType: "draft" },
  studio: { module: "studio" },
  growth: { module: "growth", entityType: "campaign" },
  commerce: { module: "commerce", entityType: "item" },
  presence: { module: "presence" },
  website: { module: "website" },
  activity: { module: "activity" },
  integrations: { module: "accounts", entityType: "connection" },
  drive: { module: "drive" },
  peaks: { module: "peaks" },
  settings: { module: "settings" },
  support: { module: "support" },
};

/** 24 hex characters = MongoDB ObjectId */
const OBJECT_ID_RE = /^[a-f\d]{24}$/i;

export interface FeedbackContext {
  url: string;
  pageLabel?: string;
  module: string;
  entityType?: string;
  entityId?: string;
  userAgent: string;
  viewport: string;
  timeZone?: string;
}

/** Works out the area, the page's name and the open item from a dashboard path. Pure, so it is tested without a browser. */
export function contextFromPath(pathname: string): { module: string; entityType?: string; entityId?: string; pageLabel?: string } {
  const segments = pathname.split("/").filter(Boolean);
  const dashIdx = segments.indexOf("dashboard");
  let moduleName = "other";
  let entityType: string | undefined;
  let entityId: string | undefined;

  if (dashIdx >= 0 && segments[dashIdx + 1]) {
    const mapped = MODULE_MAP[segments[dashIdx + 1]];
    if (mapped) {
      moduleName = mapped.module;
      const id = segments.slice(dashIdx + 2).find((s) => OBJECT_ID_RE.test(s));
      if (id) {
        entityType = mapped.entityType;
        entityId = id;
      }
    }
    if (segments[dashIdx + 1] === "settings" && segments[dashIdx + 2] === "billing") moduleName = "billing";
  }
  const crumb = crumbFor(pathname, NAV_GROUPS);
  return { module: moduleName, entityType, entityId, pageLabel: crumb.length > 0 ? crumb.join(" › ") : undefined };
}

/** What the page tells a ticket by itself: where the person is and what is open. Reads the browser, so call it when the dialog opens. */
export function captureFeedbackContext(pathname: string): FeedbackContext {
  const url = typeof window !== "undefined" ? window.location.href : pathname;
  const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const viewport = typeof window !== "undefined" ? `${window.innerWidth}x${window.innerHeight}` : "";
  let timeZone: string | undefined;
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    timeZone = undefined;
  }
  return { url, ...contextFromPath(pathname), userAgent, viewport, timeZone };
}
