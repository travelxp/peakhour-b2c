/**
 * Mutation harness for the A3 connection census (src/lib/connection-rule-census.test.ts).
 *
 * "A census that cannot fail proves nothing": each spelling the census says it catches is PLANTED in a new file under src/, the census is run, and it must FAIL; the planted file is removed
 * in a `finally`, whatever happens. The baseline (no planted file) must PASS first, or a red census would score every mutant as killed.
 *
 * Run: node scripts/mutate-connection-census.mjs
 */
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { execPath } from "node:process";

const PLANT = "src/lib/zz-census-mutant.ts";
const SPEC = "src/lib/connection-rule-census.test.ts";
/** ⚠️`npx.cmd` answers EINVAL on this platform: go through the node binary. */
const VITEST = "node_modules/vitest/vitest.mjs";

const MUTANTS = [
  ["x.connected === true", "export const a = (r: { connected?: boolean }) => r.connected === true;"],
  ["destructured connected === true", "export const a = ({ connected }: { connected?: boolean }) => connected === true;"],
  ["loose x.connected == true", "export const a = (r: { connected?: boolean }) => r.connected == true;"],
  ["yoda true === x.connected", "export const a = (r: { connected?: boolean }) => true === r.connected;"],
  ["active || error", 'export const a = (r: { status?: string }) => r.status === "active" || r.status === "error";'],
  ["error || active", 'export const a = (r: { status?: string }) => r.status === "error" || r.status === "active";'],
  ["[active, error].includes", 'export const a = (s: string) => ["active", "error"].includes(s);'],
  ["x.connected !== false", "export const a = (r: { connected?: boolean }) => r.connected !== false;"],
  ["destructured connected != false", "export const a = ({ connected }: { connected?: boolean }) => connected != false;"],
  ["yoda false !== x.connected", "export const a = (r: { connected?: boolean }) => false !== r.connected;"],
  ["single-quoted active || error", "export const a = (r: { status?: string }) => r.status === 'active' || r.status === 'error';"],
  ["backtick error || active", "export const a = (r: { status?: string }) => r.status === `error` || r.status === `active`;"],
  ["single-quoted [active, error].includes", "export const a = (s: string) => ['active', 'error'].includes(s);"],
  ["backtick [error, active].includes", "export const a = (s: string) => [`error`, `active`].includes(s);"],
  ["[error, active].includes", 'export const a = (s: string) => ["error","active"].includes(s);'],
];

const run = () => spawnSync(execPath, [VITEST, "run", SPEC], { encoding: "utf8", env: process.env });

if (existsSync(PLANT)) rmSync(PLANT);
const base = run();
if (base.status !== 0) {
  console.error("BASELINE IS RED: fix the census before mutating it.\n" + base.stdout + base.stderr);
  process.exit(2);
}
let survivors = 0;
try {
  for (const [name, line] of MUTANTS) {
    writeFileSync(PLANT, line + "\n");
    const r = run();
    const killed = r.status !== 0 && /no new file decides connection status/.test(r.stdout + r.stderr);
    console.log(`${killed ? "KILLED  " : "SURVIVED"}  ${name}`);
    if (!killed) survivors++;
  }
} finally {
  if (existsSync(PLANT)) rmSync(PLANT);
}
if (existsSync(PLANT)) { console.error("planted file was not removed"); process.exit(2); }
console.log(survivors === 0 ? "all mutants killed" : `${survivors} SURVIVED`);
process.exit(survivors === 0 ? 0 : 1);
