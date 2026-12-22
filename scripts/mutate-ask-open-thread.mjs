#!/usr/bin/env node
/**
 * Mutation harness for ASKUX (b2c): the open Ask thread is only reopened when it may be.
 *
 * Each case breaks one rule in src/lib/ask-open-thread.ts and names the spec that must go red: the pure helpers' own spec, and (for the two rules the components lean
 * on) the component spec that drives a reopened thread. A spec that never ran is not a kill, so the runner reads vitest's JSON and requires at least one failed test; it
 * prints which tests failed so a kill by the wrong guard is visible. PASS cases run the untouched source first, and a case whose anchor is missing or not unique stops
 * the run. Never kill this run mid-case: the restore is in a finally, which a kill skips. Check `git status` after.
 *
 * Run: node scripts/mutate-ask-open-thread.mjs
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LIB = "src/lib/ask-open-thread.ts";
const UNIT = "src/lib/ask-open-thread.test.ts";
const COMPONENT = "src/components/ask/ask-follow-restore.test.tsx";

const CASES = [
  ["a thread of another business may be reopened (canReopen true)", LIB, UNIT, "return Boolean(detail && businessId && detail.businessId === businessId);", "return true;"],
  ["a thread of another business may be reopened (business not compared)", LIB, UNIT, "return Boolean(detail && businessId && detail.businessId === businessId);", "return Boolean(detail && businessId);"],
  ["a thread of another business is drawn by the conversation", LIB, COMPONENT, "return Boolean(detail && businessId && detail.businessId === businessId);", "return true;"],
  ["any stored string is a thread id", LIB, UNIT, "typeof v === \"string\" && THREAD_ID.test(v)", "typeof v === \"string\""],
  ["any address value is taken as the thread", LIB, UNIT, "?.get(\"thread\");\n  return isThreadId(v) ? v : null;", "?.get(\"thread\");\n  return v ?? null;"],
  ["any remembered value is recalled", LIB, UNIT, "const v = storage.getItem(keyOf(userId, businessId));\n    return isThreadId(v) ? v : null;", "const v = storage.getItem(keyOf(userId, businessId));\n    return v;"],
  ["any error is a gone thread", LIB, UNIT, "?.status === 404;", "?.status !== undefined;"],
  ["a 404 is not a gone thread", LIB, UNIT, "?.status === 404;", "?.status === 410;"],
  ["a 404 is not a gone thread (conversation)", LIB, COMPONENT, "?.status === 404;", "?.status === 410;"],
];
const dir = mkdtempSync(join(tmpdir(), "mut-ask-open-thread-"));
const out = join(dir, "r.json");

function runSpec(spec) {
  rmSync(out, { force: true });
  const r = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", spec, "--reporter=json", `--outputFile=${out}`], { stdio: "ignore", timeout: 180_000 });
  if (r.error) throw r.error;
  const j = JSON.parse(readFileSync(out, "utf-8"));
  const failedNames = j.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === "failed").map((a) => a.title));
  return { total: j.numTotalTests, failed: j.numFailedTests, failedNames };
}

for (const spec of new Set(CASES.map((c) => c[2]))) {
  const { total, failed } = runSpec(spec);
  if (total === 0 || failed !== 0) {
    console.error(`PASS case failed: ${spec} (${failed}/${total})`);
    process.exit(2);
  }
  console.log(`pass  ${spec} (${total} tests)`);
}

let survived = 0;
for (const [name, file, spec, from, to] of CASES) {
  const original = readFileSync(file, "utf-8");
  const text = original.replaceAll("\r\n", "\n");
  const count = text.split(from).length - 1;
  if (count !== 1) {
    console.error(`anchor not unique or missing for "${name}" (${count})`);
    process.exit(2);
  }
  let result;
  try {
    writeFileSync(file, text.replace(from, () => to));
    result = runSpec(spec);
  } finally {
    writeFileSync(file, original);
  }
  const killed = result.total > 0 && result.failed > 0;
  if (!killed) survived++;
  console.log(`${killed ? "killed  " : "SURVIVED"}  ${name} (${result.failed}/${result.total})${killed ? `  by: ${result.failedNames.slice(0, 2).join(" | ").slice(0, 140)}` : ""}`);
}
rmSync(dir, { recursive: true, force: true });
console.log(survived === 0 ? `all ${CASES.length} mutants killed` : `${survived} SURVIVED`);
process.exit(survived === 0 ? 0 : 1);
