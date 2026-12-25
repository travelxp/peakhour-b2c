/**
 * Mutation harness for the ABANDONED CARTS view guards (lane AC-UI, owner 2026-12-23).
 *
 * WHAT THIS DEFENDS: three rules in src/lib/carts-ac.ts. (1) Setup step 3 is done only when Shopify's consent was seen: a null read is "Could not check", never done.
 * (2) The funnel card draws only reasons with a count, says "Counts start when reminders are on" with reminders off, and never draws a null read as zeros.
 * (3) A Shopify admin link is built only from a safe shop handle; none for null. Each mutant breaks one rule and the spec must fail on it.
 *
 * Discipline: each anchor appears exactly once; the spec is green at baseline; files are restored from an in-memory copy (also on a signal); a runner that crashed is not a kill.
 *
 * Run: node scripts/mutate-carts-ac.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { execPath } from "node:process";

const TARGET = "src/lib/carts-ac.ts";
const SPECS = ["src/lib/carts-ac.test.ts", "src/components/commerce/carts-ac.test.tsx", "src/lib/carts-ac-round5.test.ts", "src/lib/carts-ac-test-codes.test.ts", "src/lib/carts-ac-dryrun-safe.test.ts", "src/components/commerce/carts-ac-dryrun-safe.test.tsx", "src/components/commerce/carts-ac-round5.test.tsx"];
const VITEST = "node_modules/vitest/vitest.mjs";

const MUTANTS = [
  { name: "step 3 done on a null read", anchor: 'if (o === null) return "unknown";', mutated: 'if (o === null) return "done";' },
  { name: "step 3 done when not seen", anchor: 'return o.seen ? "done" : "todo";', mutated: 'return "done";' },
  { name: "step 3 not seen on a null read", anchor: 'if (o === null) return "unknown";', mutated: 'if (o === null) return "todo";' },
  { name: "funnel bars drawn for zero counts", anchor: ".filter((r) => r.count > 0)", mutated: "" },
  { name: "funnel drawn with reminders off", anchor: 'if (!remindersOn) return { kind: "off" };', mutated: "" },
  { name: "null funnel drawn as zeros", anchor: 'if (funnel === null) return { kind: "unread" };', mutated: 'if (funnel === null) funnel = { windowDays: 0, abandoned: 0, reminded: 0, orderedAfterReminder: 0, orderedWithoutReminder: 0, excluded: {}, valueLeft: [] };' },
  { name: "absent funnel drawn as a card", anchor: 'if (funnel === undefined) return { kind: "hidden" };', mutated: "" },
  { name: "shopify link built for any handle", anchor: 'if (!handle || !/^[a-z0-9][a-z0-9-]*$/i.test(handle)) return null;', mutated: "if (!handle) return null;" },
  { name: "shopify link built for a null handle", anchor: 'if (!handle || !/^[a-z0-9][a-z0-9-]*$/i.test(handle)) return null;', mutated: 'if (false) return null;' },
  { name: "could-get-a-reminder drops the cart-button hold", anchor: " + (x.covered_by_cart_button ?? 0);", mutated: ";" },
  { name: "any 404 is absent", anchor: "e.status === 404 && e.code === \"NOT_FOUND\" && e.message === ROUTE_NOT_FOUND_MESSAGE", mutated: "e.status === 404" },
  { name: "whatsapp unread drawn as not ready", anchor: 'b.whatsappReady === null ? "unread"', mutated: 'false ? "unread"' },
  { name: "step 3 drops Checkout only (turning WhatsApp on)", anchor: '"Marketing opt-in", "WhatsApp", "Checkout only", "Save"];', mutated: '"Marketing opt-in", "WhatsApp", "Save"];' },
  { name: "dry run ignores the emergency stop", anchor: "if (r.stopped) return", mutated: "if (false) return" },
  { name: "dry run ignores reminders off", anchor: "if (r.remindersOn === false) return", mutated: "if (false) return" },
  { name: "Remind at promised while nothing will be sent", anchor: '${sending ? "Remind at" : "Would remind at"}', mutated: '${"Remind at"}' },
  { name: "not_due already reminded read as not due", anchor: "return c.reminded ? {", mutated: "return false ? {" },
  { name: "plan_unknown read as a known blocker", anchor: 'const BLOCKER_UNREAD = new Set(["unknown", "plan_unknown"]);', mutated: "const BLOCKER_UNREAD = new Set<string>();" },
  { name: "notCounting ignored", anchor: 'if (!n) return "";', mutated: 'return "";' },
  { name: "too_old labelled as reminders off", anchor: 'label: "Too late to remind"', mutated: 'label: "Too late: reminders were off"' },
  { name: "two-store cantTell read as not seen", anchor: 'if (o.cantTell) return "unknown";', mutated: "" },
  { name: "ordered row invents a duration", anchor: 'why: c.at ? `ordered ${fmt(c.at)}` : "ordered"', mutated: 'why: c.at ? "ordered 5 minutes later" : "ordered"' },
  { name: "notCounting off not handled", anchor: 'if (n === "off") return COUNTS_START_LINE;', mutated: "" },
  { name: "an older test taken for the new one", anchor: "Date.parse(test.lastAt) >= Date.parse(sentAt) - 1000", mutated: "true" },
  { name: "test poll never stops on a settled test", anchor: 'if (isThisTest(a.test, a.sentAt) && a.test!.status !== "sent") return "stop";', mutated: "" },
  { name: "test poll runs while hidden", anchor: 'return a.hidden ? "wait" : "refetch";', mutated: 'return "refetch";' },
  { name: "test poll has no time limit", anchor: "if (a.now - a.startedAt >= TEST_POLL_FOR_MS) return \"stop\";", mutated: "" },
  { name: "dry run ignores a blocker", anchor: "if (r.blocker) return dryRunBlockerWords(r.blocker, empty);", mutated: "" },
  { name: "SEND_FAILED read as not accepted", anchor: 'case "SEND_FAILED":\n      return { text: "We couldn\'t confirm that the test was sent.', mutated: 'case "SEND_FAILED":\n      return { text: "WhatsApp did not accept the test message.' },
  { name: "phone codes link to the business settings", anchor: 'export const TEST_PROFILE_HREF = WHATSAPP_SETTINGS_HREF;', mutated: 'export const TEST_PROFILE_HREF = "/dashboard/settings";' },
  { name: "a 4xx read as unknown", anchor: 'status >= 400 && status < 500', mutated: "false" },
  { name: "quiet hours promise a wait while nothing will be sent", anchor: '${sending ? "Waits until" : "Would wait until"}', mutated: '${"Waits until"}' },
  { name: "unknown test outcome says nothing was sent", anchor: "\n  return { text: TEST_UNKNOWN_LINE, profileLink: false };\n}", mutated: '\n  return { text: "Nothing was sent.", profileLink: false };\n}' },
  { name: "cart button pointed at while hidden", anchor: "b.whatsappReady === true && !b.hiddenReason", mutated: "b.whatsappReady === true" },
  { name: "cart button pointed at while WhatsApp not ready", anchor: "b.whatsappReady === true && !b.hiddenReason", mutated: "!b.hiddenReason" },
  // round 5 (2026-12-24)
  { name: "two-store consent step counted again", anchor: "if (consent && !r.shopifyOptIn?.cantTell) steps.push(", mutated: "if (consent) steps.push(" },
  { name: "pill tone ignores unknown", anchor: 'return s === "done" ? "ok" : s === "unknown" ? "med" : "high"; };', mutated: 'return s === "done" ? "ok" : "high"; };' },
  { name: "two-store note drawn red", anchor: "export const consentNoteIsNeutral = (t: string): boolean => t === CANT_TELL_LINE;", mutated: "export const consentNoteIsNeutral = (t: string): boolean => false;" },
  { name: "no_store_connection notCounting falls to the generic line", anchor: '  if (n === "no_store_connection") return NO_STORE_CONNECTION_LINE;\n', mutated: "" },
  { name: "no_store_connection blocker falls to the generic line", anchor: '  if (b === "no_store_connection") return NO_STORE_CONNECTION_LINE;\n', mutated: "" },
  { name: "first-time label drawn for a null firstTime", anchor: 'why: c.firstTime ? "first-time shopper, no WhatsApp consent"', mutated: 'why: c.firstTime !== false ? "first-time shopper, no WhatsApp consent"' },
  // round 7 (2026-12-25)
  { name: "NO_PLAN falls to the generic 4xx line", anchor: '    case "NO_PLAN":\n', mutated: '    case "NO_PLAN_X":\n' },
  { name: "STORE_DETAILS_MISSING falls to the generic 4xx line", anchor: '    case "STORE_DETAILS_MISSING":\n', mutated: '    case "STORE_DETAILS_MISSING_X":\n' },
  { name: "NOT_READY words dropped", anchor: '    case "NOT_READY":\n', mutated: '    case "NOT_READY_X":\n' },
  { name: "SEND_REJECTED falls to the generic 5xx line", anchor: '    case "SEND_REJECTED":\n', mutated: '    case "SEND_REJECTED_X":\n' },
  { name: "PHONE_OPTED_OUT falls to the generic 4xx line", anchor: '    case "PHONE_OPTED_OUT":\n', mutated: '    case "PHONE_OPTED_OUT_X":\n' },
];

const original = readFileSync(TARGET, "utf8");
const restore = () => writeFileSync(TARGET, original);
let stop = false;
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { stop = true; });

const run = () => spawnSync(execPath, [VITEST, "run", ...SPECS], { encoding: "utf8", env: process.env });
const base = run();
if (base.status !== 0) {
  console.error("baseline is not green; fix the specs first\n" + base.stdout.slice(-800));
  process.exit(2);
}
let survived = 0;
try {
  for (const m of MUTANTS) {
    if (stop) break;
    const n = original.split(m.anchor).length - 1;
    if (n !== 1) throw new Error(`anchor for "${m.name}" appears ${n} times, need exactly 1`);
    writeFileSync(TARGET, original.replace(m.anchor, () => m.mutated));
    const r = run();
    restore();
    const out = (r.stdout ?? "") + (r.stderr ?? "");
    const failed = r.status !== 0 && /Tests\s+\d+ failed/.test(out);
    const crashed = r.status !== 0 && !failed;
    if (crashed) throw new Error(`runner crashed on "${m.name}"\n${out.slice(-600)}`);
    console.log(`${failed ? "KILLED  " : "SURVIVED"} ${m.name}`);
    if (!failed) survived++;
  }
} finally {
  restore();
}
if (survived) {
  console.error(`${survived} mutant(s) survived`);
  process.exit(1);
}
console.log("all mutants killed; file restored");
