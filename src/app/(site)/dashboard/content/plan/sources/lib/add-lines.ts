import type { CreateSourceInput, FetchFrequency, SourceType } from "../types";
import { defaultDisplayName, detectSourceType } from "./detect-type";

/**
 * The add box: what a pasted line becomes. One line is one source; Peakhour works out what it is.
 * A bare @name could be X or Instagram, so it is asked ("X or Instagram?") and never guessed: an Instagram account Peakhour cannot read must not be saved by default.
 */

export interface Candidate {
  /** The address as stored: lower-cased for handles, unchanged path for links. Also the key a person's edits hang on. */
  identifier: string;
  type: SourceType;
  name: string;
  frequency: FetchFrequency;
  /** A bare @name could be X or Instagram: nothing is assumed, and the person must pick before Add is on. `type` is a placeholder until then. */
  ambiguous?: boolean;
  /** From an imported list: kept out of the text box. */
  fromFile?: boolean;
}

export interface BadLine {
  line: string;
}

const LABEL = /^[a-z0-9-]+$/i;

/** "host.tld", "host.tld:8080" or "host.tld/path": checked label by label, with no nested repetition for a pattern to backtrack on. */
function isBareDomain(line: string): boolean {
  if (/\s/.test(line)) return false;
  const slash = line.indexOf("/");
  const authority = slash < 0 ? line : line.slice(0, slash);
  const colon = authority.indexOf(":");
  const host = colon < 0 ? authority : authority.slice(0, colon);
  if (colon >= 0 && !/^\d{1,5}$/.test(authority.slice(colon + 1))) return false;
  const labels = host.split(".");
  return labels.length >= 2 && labels.every((l) => LABEL.test(l));
}
const HANDLE = /^@[A-Za-z0-9_.]{1,60}$/;

/** No real link or name is longer; a longer line is refused before any pattern runs on it (pasted text is untrusted input). */
export const MAX_LINE = 2048;

/** A link with its scheme, a handle, or null when the line is neither (a sentence, a number). */
export function cleanLine(raw: string): string | null {
  if (raw.length > MAX_LINE * 2) return null;
  // trailing commas and semicolons are dropped with a plain loop (a `/[,;]+$/` regex is quadratic on a long run of commas)
  let line = raw.trim();
  while (line.length > 0 && (line.endsWith(",") || line.endsWith(";"))) line = line.slice(0, -1);
  if (!line || line.length > MAX_LINE) return null;
  if (HANDLE.test(line)) return line.toLowerCase();
  if (/^https?:\/\/\S+$/i.test(line)) {
    try {
      const u = new URL(line);
      return u.hostname.includes(".") ? line : null;
    } catch {
      return null;
    }
  }
  if (isBareDomain(line)) return `https://${line}`;
  return null;
}

/** A bare @name is ambiguous (X or Instagram); a link says what it is. */
export const isAmbiguous = (identifier: string): boolean => identifier.startsWith("@");

export function typeOf(identifier: string): SourceType {
  return identifier.startsWith("@") ? "x_handle" : detectSourceType(identifier);
}

export function nameOf(identifier: string): string {
  if (identifier.startsWith("@")) return identifier;
  return defaultDisplayName(identifier).replace(/^www\./i, "");
}

/** The identity of a line: a handle ignores case; a link ignores the case of its scheme and host only (a path is case-sensitive: /Feed and /feed are two addresses). */
function keyOf(identifier: string): string {
  if (identifier.startsWith("@")) return identifier.toLowerCase();
  try {
    const u = new URL(identifier);
    return `${u.protocol}//${u.host}${u.pathname}${u.search}${u.hash}`;
  } catch {
    return identifier;
  }
}

/** Every line of the box: the sources it holds (first of each address) and the lines that are not links or names. */
export function parseLines(text: string): { candidates: Candidate[]; bad: BadLine[] } {
  const seen = new Set<string>();
  const candidates: Candidate[] = [];
  const bad: BadLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const identifier = cleanLine(raw);
    if (!identifier) {
      bad.push({ line: raw.trim() });
      continue;
    }
    if (seen.has(keyOf(identifier))) continue;
    seen.add(keyOf(identifier));
    candidates.push({ identifier, type: typeOf(identifier), name: nameOf(identifier), frequency: "daily", ...(isAmbiguous(identifier) ? { ambiguous: true } : {}) });
  }
  return { candidates, bad };
}

export interface Edit {
  name?: string;
  type?: SourceType;
  frequency?: FetchFrequency;
  leaveOut?: boolean;
}

/** The pasted sources followed by the imported ones, an address once, each with the person's changes applied and the ones they left out removed. */
export function withEdits(pasted: Candidate[], imported: Candidate[], edits: ReadonlyMap<string, Edit>): Candidate[] {
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const c of [...pasted, ...imported]) {
    const key = keyOf(c.identifier);
    if (seen.has(key)) continue;
    seen.add(key);
    const e = edits.get(key);
    if (e?.leaveOut) continue;
    // the name is shown as typed (a trailing space is part of typing "My feed"); it is trimmed once, when the request is made
    out.push({ ...c, ...(e?.name !== undefined ? { name: e.name } : {}), ...(e?.type ? { type: e.type, ambiguous: false } : {}), ...(e?.frequency ? { frequency: e.frequency } : {}) });
  }
  return out;
}

export const editKey = keyOf;

export const toCreate = (c: Candidate): CreateSourceInput => ({ type: c.type, identifier: c.identifier, displayName: c.name.trim() || nameOf(c.identifier), fetchFrequency: c.frequency });
