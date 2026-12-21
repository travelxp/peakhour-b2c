import type { CreateSourceInput, FetchFrequency, SourceType } from "../types";
import { defaultDisplayName, detectSourceType } from "./detect-type";

/**
 * The add box: what a pasted line becomes. One line is one source; Peakhour works out what it is.
 * A bare @name is an Instagram account (the design's example); "Change" lets the person say X instead.
 */

export interface Candidate {
  /** The address as stored: lower-cased for handles, unchanged path for links. Also the key a person's edits hang on. */
  identifier: string;
  type: SourceType;
  name: string;
  frequency: FetchFrequency;
  /** From an imported list: kept out of the text box. */
  fromFile?: boolean;
}

export interface BadLine {
  line: string;
}

const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/\S*)?$/i;
const HANDLE = /^@[A-Za-z0-9_.]{1,60}$/;

/** A link with its scheme, a handle, or null when the line is neither (a sentence, a number). */
export function cleanLine(raw: string): string | null {
  const line = raw.trim().replace(/[,;]+$/, "");
  if (!line) return null;
  if (HANDLE.test(line)) return line.toLowerCase();
  if (/^https?:\/\/\S+$/i.test(line)) {
    try {
      const u = new URL(line);
      return u.hostname.includes(".") ? line : null;
    } catch {
      return null;
    }
  }
  if (DOMAIN.test(line)) return `https://${line}`;
  return null;
}

export function typeOf(identifier: string): SourceType {
  return identifier.startsWith("@") ? "instagram_handle" : detectSourceType(identifier);
}

export function nameOf(identifier: string): string {
  if (identifier.startsWith("@")) return identifier;
  return defaultDisplayName(identifier).replace(/^www\./i, "");
}

const keyOf = (identifier: string) => identifier.toLowerCase();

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
    candidates.push({ identifier, type: typeOf(identifier), name: nameOf(identifier), frequency: "daily" });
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
export function withEdits(pasted: Candidate[], imported: Candidate[], edits: Record<string, Edit>): Candidate[] {
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const c of [...pasted, ...imported]) {
    const key = keyOf(c.identifier);
    if (seen.has(key)) continue;
    seen.add(key);
    const e = edits[key];
    if (e?.leaveOut) continue;
    out.push({ ...c, ...(e?.name?.trim() ? { name: e.name.trim() } : {}), ...(e?.type ? { type: e.type } : {}), ...(e?.frequency ? { frequency: e.frequency } : {}) });
  }
  return out;
}

export const editKey = keyOf;

export const toCreate = (c: Candidate): CreateSourceInput => ({ type: c.type, identifier: c.identifier, displayName: c.name, fetchFrequency: c.frequency });
