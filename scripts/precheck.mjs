/**
 * `npm run precheck`: what CI's Tests workflow would say about this branch, before a push.
 *
 *   npm run precheck             type-check, lint, the repo-wide guard tests, and the tests related to your changes
 *                                (a few minutes: the type-check and lint dominate, and run side by side)
 *   npm run precheck -- --fast   the guard tests and the changed-file tests only (under a minute)
 *   npm run precheck -- --budget also `npm run build` + `npm run budget` (several minutes): do this when you touch a dashboard
 *                                route, add a dependency or a large component
 *
 * ★WHY. 2026-12-23: of the 13 red b2c PR runs by 11:00 UTC, 8 were the BUNDLE BUDGET (a route grew past its 10% limit; one
 * lane's PRs failed it five times) and 5 the unit tests, 4 of those repo-wide guard tests (no-hardcoded-colours, type-floor,
 * locale-callers). CI found each after a push. A guard test scans source TEXT, so a change anywhere can fail it and
 * `vitest --changed` never selects it; that is why they are listed by name below.
 *
 * ★GUARD_TESTS is a list on purpose: add a test here when it scans the whole tree (a census, a ratchet, a "no X anywhere" rule)
 * rather than the code it sits beside. scripts/precheck.test.mjs fails when a listed file is renamed or removed.
 * Not listed: tests that read a SIBLING repo's checkout (meta-ads-view.test.ts reads peakhour-api) or time out under load.
 *
 * Not covered: the full suite, which CI runs.
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const GUARD_TESTS = [
  "src/lib/no-hardcoded-colours.test.ts",
  "src/lib/type-floor.test.ts",
  "src/lib/locale-callers.test.ts",
  "src/lib/number-format.census.test.ts",
  "src/lib/connection-rule-census.test.ts",
  "src/lib/brand-guard.test.ts",
  "src/lib/dashboard-floor-imports.test.ts",
  "src/lib/media-picker-guard.test.ts",
  "src/lib/jsx-entities.test.ts",
  "src/providers/session-boundaries.test.ts",
];

/** The commands, in the order they are reported. */
export function commands({ fast = false, budget = false, base = "origin/master" } = {}) {
  const cmds = [
    // 30 s a test: they scan the whole tree, and the default 5 s fails jsx-entities when the type-check and lint run beside it.
    { name: "guard tests", cmd: `npx vitest run --testTimeout=30000 ${GUARD_TESTS.join(" ")}` },
    { name: "tests related to your changes", cmd: `npx vitest run --changed ${base} --passWithNoTests` },
  ];
  if (!fast) cmds.unshift({ name: "type-check", cmd: "npx tsc --noEmit" }, { name: "lint", cmd: "npm run lint" });
  // The budget reads the build's output, so the two are one command. It is a ceiling the owner set: never raise a baseline to get green.
  if (budget) cmds.push({ name: "build + bundle budget", cmd: "npm run build && npm run budget" });
  return cmds;
}

/** Run one command, buffering its output so parallel runs do not interleave. */
function run({ name, cmd }, cwd) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(cmd, { cwd, shell: true });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ name, cmd, code, out, secs: Math.round((Date.now() - t0) / 1000) }));
  });
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const fast = process.argv.includes("--fast");
  const budget = process.argv.includes("--budget");
  const missing = GUARD_TESTS.filter((f) => !existsSync(path.join(root, f)));
  if (missing.length) {
    console.log(`precheck: guard test file(s) not found, fix GUARD_TESTS in scripts/precheck.mjs:\n  ${missing.join("\n  ")}`);
    process.exit(2);
  }
  const results = await Promise.all(
    commands({ fast, budget }).map(async (c) => {
      const r = await run(c, root);
      console.log(`${r.code === 0 ? "ok  " : "FAIL"} ${r.name} (${r.secs}s)`);
      return r;
    }),
  );
  const failed = results.filter((r) => r.code !== 0);
  for (const r of failed) console.log(`\n━━ ${r.name}: ${r.cmd} ━━\n${r.out.trim()}`);
  console.log(`\nprecheck: ${results.length - failed.length}/${results.length} passed${fast ? " (type-check and lint skipped)" : ""}`);
  if (failed.length) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
