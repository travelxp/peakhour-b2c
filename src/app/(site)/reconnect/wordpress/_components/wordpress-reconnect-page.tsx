"use client";

import { useSearchParams } from "next/navigation";
import { WordpressMove } from "./wordpress-move";
import { WordpressReconnect } from "./wordpress-reconnect";

/** One address for both things the plugin opens here: `move=1` is a site that moved, otherwise a reinstalled one. */
export function WordpressReconnectPageBody() {
  return useSearchParams().get("move") === "1" ? <WordpressMove /> : <WordpressReconnect />;
}
