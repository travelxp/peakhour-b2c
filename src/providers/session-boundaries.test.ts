/**
 * Where sign-in and react-query are shipped (audit 2026-12-31: the root layout held both, so every public page carried them).
 * Reads the import graph of each route: its page or not-found file plus every layout above it.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_PATH } from "./app-routes";

const src = resolve(__dirname, "..");
const site = join(src, "app", "(site)");

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(src, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  for (const end of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) {
    const file = base + end;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

const IMPORTS = /(?:^|\n)\s*(?:import|export)\s+(type\s+)?[^;'"]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|(?:^|\n)\s*import\s*["']([^"']+)["']/g;
const cache = new Map<string, string[]>();
function importsOf(file: string): string[] {
  let found = cache.get(file);
  if (!found) {
    found = /\.tsx?$/.test(file)
      ? [...readFileSync(file, "utf8").matchAll(IMPORTS)].filter((m) => !m[1]).map((m) => m[2] ?? m[3] ?? m[4]!)
      : [];
    cache.set(file, found);
  }
  return found;
}

/** Every package name and source file (relative to src, forward slashes) the entries reach. */
function reach(entries: string[]): Set<string> {
  const seen = new Set<string>();
  const out = new Set<string>();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    out.add(relative(src, file).replace(/\\/g, "/"));
    for (const spec of importsOf(file)) {
      const next = resolveImport(file, spec);
      if (next) queue.push(next);
      else out.add(spec);
    }
  }
  return out;
}

const all: string[] = [];
(function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else all.push(full);
  }
})(site);

/** Route files with their layouts, the root layout included. */
const routes = all
  .filter((f) => /[\\/](page|not-found)\.tsx$/.test(f))
  .map((file) => {
    const chain = [file];
    for (let dir = dirname(file); dir.startsWith(site); dir = dirname(dir)) {
      const layout = join(dir, "layout.tsx");
      if (existsSync(layout)) chain.push(layout);
    }
    return { name: relative(site, file).replace(/\\/g, "/"), graph: reach(chain) };
  });

/** The URL a file under (site) serves, route groups dropped. */
const urlOf = (file: string) => `/${relative(site, dirname(file)).replace(/\\/g, "/").replace(/\([^/]*\)\/?/g, "")}`;
const AUTH = "providers/auth-provider.tsx";
const QUERY = "@tanstack/react-query";

describe("sign-in and react-query stay off public pages", () => {
  const publicRoutes = routes.filter((r) => !APP_PATH.test(`/${r.name}`) && !r.name.startsWith("growth/confirm/"));

  it("finds the public pages it guards", () => {
    const names = publicRoutes.map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(["page.tsx", "pricing/page.tsx", "cookie-policy/page.tsx", "not-found.tsx"]));
  });

  it("no public page ships the auth provider or react-query", () => {
    const bad = publicRoutes.filter((r) => r.graph.has(AUTH) || r.graph.has(QUERY)).map((r) => r.name);
    expect(bad).toEqual([]);
  });

  it("the app's routes do not ship the public pages' own session read", () => {
    const bad = routes.filter((r) => r.name.startsWith("dashboard/") && r.graph.has("lib/session-read.ts"));
    expect(bad.map((r) => r.name)).toEqual([]);
  });

  it("APP_PATH covers every layout that mounts sign-in, and names none that does not", () => {
    const mounts = all.filter(
      (f) =>
        /[\\/](layout|page|template)\.tsx$/.test(f) &&
        /<(SessionProviders|AuthProvider)\b/.test(readFileSync(f, "utf8")),
    );
    const urls = mounts.map(urlOf);
    expect(urls).toEqual(expect.arrayContaining(["/dashboard", "/auth"]));
    expect(urls.filter((u) => !APP_PATH.test(u))).toEqual([]);
    const named = APP_PATH.source.match(/\(([a-z|-]+)\)/)![1]!.split("|");
    expect(named.map((n) => `/${n}`).sort()).toEqual([...urls].sort());
  });

  it("a route that reads the session or react-query has the provider in its layouts", () => {
    const reads = new Map<string, boolean>(); // each file once: hundreds of routes share them
    const readsAuth = (f: string) => {
      if (!reads.has(f)) reads.set(f, f !== AUTH && /\.tsx?$/.test(f) && /\buse(Optional)?Auth\(\)/.test(readFileSync(join(src, f), "utf8")));
      return reads.get(f)!;
    };
    const needsAuth = (g: Set<string>) => [...g].some(readsAuth);
    const bad = routes.filter(
      (r) =>
        (needsAuth(r.graph) && !r.graph.has("providers/session-providers.tsx")) ||
        (r.graph.has(QUERY) && !r.graph.has("providers/query-provider.tsx")),
    );
    expect(bad.map((r) => r.name)).toEqual([]);
  });
});
