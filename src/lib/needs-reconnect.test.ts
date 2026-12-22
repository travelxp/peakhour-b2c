import { describe, expect, it } from "vitest";
import { statusNeedsReconnect } from "@/lib/channel-connection";

describe("statusNeedsReconnect (A3-4)", () => {
  it("a GSC/GA4 needs_reauth or expired status reads as Reconnect, never Not connected", () => {
    expect(statusNeedsReconnect("needs_reauth")).toBe(true);
    expect(statusNeedsReconnect("expired")).toBe(true);
    expect(statusNeedsReconnect("active")).toBe(false);
    expect(statusNeedsReconnect("disconnected")).toBe(false);
    expect(statusNeedsReconnect(undefined)).toBe(false);
  });
});

import { presenceConnectionWords } from "@/lib/presence-panels";
import { CONNECTION_WORDS } from "@/lib/channel-connection";

describe("presence words (A3-14)", () => {
  it("a stopped Presence login uses the one connection word", () => {
    expect(presenceConnectionWords("needs_reconnect")).toBe(CONNECTION_WORDS.needs_reconnect);
    expect(presenceConnectionWords("not_connected")).toBe(CONNECTION_WORDS.not_connected);
    expect(presenceConnectionWords("sync_failing")).toBe(CONNECTION_WORDS.connected);
  });
});
