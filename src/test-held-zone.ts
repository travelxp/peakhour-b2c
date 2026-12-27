import { setTeamTimeZone } from "@/lib/team-time-zone";

// Vitest setup (see vitest.config.ts): a business zone is held for the plain date formatters (`lib/zoned-format`, the Inbox's), so a unit test is deterministic on any host.
setTeamTimeZone("UTC");
