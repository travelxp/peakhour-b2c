/**
 * One WhatsApp message in the editor (Content > WhatsApp > Message templates > one message).
 *
 * THE MERCHANT WRITES IN WORDS, META STORES NUMBERS. A blank is typed as {customer name}; Meta wants {{1}} and a made-up example for it. These
 * functions convert between the two so the merchant never sees a number, and the stored text, the names and the examples cannot drift apart:
 * `toStored` numbers the blanks by first appearance and keeps each one's example, `fromStored` puts the names back.
 */
import type { MessageKind } from "@/lib/wa-channel";

export interface Blank {
  label: string;
  example: string;
}

const TOKEN = /(?<!\{)\{([^{}\n]{1,40})\}(?!\})/g;
const STORED = /\{\{\s*(\d{1,2})\s*\}\}/g;

const norm = (s: string): string => s.trim().replace(/\s+/g, " ").toLowerCase();

/** The blanks written in friendly text, once each, in order of first appearance. A name written twice is one blank. */
export function blanksOf(friendly: string): string[] {
  const seen = new Map<string, string>();
  for (const m of friendly.matchAll(TOKEN)) {
    const label = m[1]!.trim().replace(/\s+/g, " ");
    if (label && !seen.has(norm(label))) seen.set(norm(label), label);
  }
  return [...seen.values()];
}

/** Friendly text -> Meta's text and the blanks, in the same order. `known` carries examples the merchant already typed, matched by name. */
export function toStored(friendly: string, known: ReadonlyArray<Blank> = []): { text: string; variables: Blank[] } {
  const labels = blanksOf(friendly);
  const variables = labels.map((label) => ({ label, example: known.find((k) => norm(k.label) === norm(label))?.example ?? "" }));
  const text = friendly.replace(TOKEN, (whole, raw: string) => {
    const i = labels.findIndex((l) => norm(l) === norm(raw));
    return i < 0 ? whole : `{{${i + 1}}}`;
  });
  return { text, variables };
}

/** Meta's text and the stored names -> friendly text. A blank with no stored name reads "detail 2" rather than a bare number. */
export function fromStored(text: string, variables: ReadonlyArray<Blank> | undefined): string {
  return text.replace(STORED, (_w, n: string) => `{${variables?.[Number(n) - 1]?.label?.trim() || `detail ${n}`}}`);
}

/**
 * The blanks the editor holds for a stored message, in the order `blanksOf` finds them in the friendly text. Each takes its stored name and example
 * by its number; a row saved without names (an older message) gets "detail n" and no example rather than losing the blank.
 */
export function variablesFromStored(text: string, variables: ReadonlyArray<Blank> | undefined): Blank[] {
  const out: Blank[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(STORED)) {
    const n = Number(m[1]);
    const label = variables?.[n - 1]?.label?.trim().replace(/\s+/g, " ") || `detail ${n}`;
    if (seen.has(norm(label))) continue;
    seen.add(norm(label));
    out.push({ label, example: variables?.[n - 1]?.example ?? "" });
  }
  return out;
}

/** The message as the shopper reads it: each blank shows its example, or its name while it has none. */
export function renderPreview(friendly: string, variables: ReadonlyArray<Blank>): string {
  return friendly.replace(TOKEN, (whole, raw: string) => {
    const v = variables.find((b) => norm(b.label) === norm(raw));
    return v ? v.example.trim() || v.label : whole;
  });
}

/** True when a button link has a blank ({{1}}) in it. */
export const hasLinkBlank = (url: string | undefined): boolean => /\{\{\s*1\s*\}\}/.test(url ?? "");

/** The three blanks the editor offers with one press. */
export const BLANK_SUGGESTIONS = ["customer name", "order number", "other detail"] as const;

export interface CheckLine {
  /** "fix" stops Send to Meta; "warn" is worth reading and does not stop it; "ok" is a plain tick. */
  tone: "fix" | "warn" | "ok";
  title: string;
  detail?: string;
}

export interface EditorState {
  name: string;
  kind: MessageKind;
  /** Friendly text, blanks as {name}. */
  body: string;
  header: string;
  footer: string;
  variables: Blank[];
  /** The button's words and where it opens: one without the other is half a button. */
  buttonText?: string;
  buttonUrl?: string;
  /** The example link Meta needs when the button's link ends in {{1}}. */
  buttonExample?: string;
}

export const LIMITS = { body: 1024, header: 60, footer: 60 } as const;

/** What can be seen to be wrong before Meta reads it. Free, instant and the same rules the api refuses with. */
export function localChecks(s: EditorState): CheckLine[] {
  const out: CheckLine[] = [];
  const body = s.body.trim();
  if (!body) out.push({ tone: "fix", title: "Write the message", detail: "There is nothing to send yet." });
  if (!s.name.trim()) out.push({ tone: "fix", title: "Give it a name", detail: "It is for your own list. Customers never see it." });
  if (body.length > LIMITS.body) out.push({ tone: "fix", title: "The message is too long", detail: `It is ${body.length} letters. Meta allows ${LIMITS.body}.` });
  if (s.header.length > LIMITS.header) out.push({ tone: "fix", title: "The heading is too long", detail: `Meta allows ${LIMITS.header} letters.` });
  if (/[{}]/.test(s.header)) out.push({ tone: "fix", title: "The heading can't have gold words", detail: "Keep the heading plain, or move the word into the message." });
  if (s.footer.length > LIMITS.footer) out.push({ tone: "fix", title: "The small print is too long", detail: `Meta allows ${LIMITS.footer} letters.` });
  if (Boolean((s.buttonText ?? "").trim()) !== Boolean((s.buttonUrl ?? "").trim())) {
    out.push({ tone: "fix", title: "Finish the button", detail: "A button needs both its words and where it opens. Fill in both, or clear both." });
  }
  if (hasLinkBlank(s.buttonUrl) && !(s.buttonExample ?? "").trim()) {
    out.push({ tone: "fix", title: "Add an example link for the button", detail: "The button's link has a gold word, so Meta needs a real-looking link to check, for example https://tablestory.in/o/TS-1042." });
  }
  const labels = blanksOf(s.body);
  if (labels.length && (/^\s*\{[^{}\n]+\}/.test(body) || /\{[^{}\n]+\}[\s.!?,]*$/.test(body))) {
    out.push({ tone: "fix", title: "Don't start or end the message with a gold word", detail: "Meta won't take it. Add a few words before or after." });
  }
  for (const label of labels) {
    if (!s.variables.find((v) => norm(v.label) === norm(label))?.example.trim()) {
      out.push({ tone: "fix", title: `Add an example for “${label}”`, detail: "Meta needs a made-up example for every gold word." });
    }
  }
  if (!out.length) {
    out.push({ tone: "ok", title: "The heading, message and small print are short enough" });
    if (labels.length) out.push({ tone: "ok", title: "Every gold word has an example" });
  }
  return out;
}

/** The api's lowercase snake_case name from what the merchant typed: "Order delayed!" -> "order_delayed". */
export function nameFromTitle(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

/**
 * The api's name for a message from its title. A title with no Latin letters or digits (Hindi, Malayalam, an emoji) has no name of its own, so it
 * gets a short generated one: `message_<seed>`. `seed` is fixed per editor, so the name does not change as the merchant types.
 */
export function nameFor(title: string, seed: string): string {
  const own = nameFromTitle(title);
  if (own) return own;
  return title.trim() ? `message_${seed}` : "";
}

/** "order_delayed" -> "Order delayed". */
export function titleFromName(name: string): string {
  const t = name.replace(/_/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
}

/** The starts offered on a new message. The sentence goes in the goal box. */
export const START_FROM: ReadonlyArray<{ label: string; goal: string }> = [
  { label: "A late order", goal: "Tell a customer their order is running late and give the new delivery date." },
  { label: "Back in stock", goal: "Tell a customer an item they wanted is back in stock, with a link to buy it." },
  { label: "An offer", goal: "Tell customers who agreed to offers about a limited offer and when it ends." },
  { label: "Asking for a review", goal: "Ask a customer for a review a few days after their order arrived." },
];

/** Languages by name; the code is what Meta stores. */
export const LANGUAGES: ReadonlyArray<{ code: string; name: string }> = [
  ["en", "English"], ["en_GB", "English (UK)"], ["en_US", "English (US)"], ["hi", "Hindi"], ["ml", "Malayalam"], ["ta", "Tamil"], ["te", "Telugu"],
  ["kn", "Kannada"], ["mr", "Marathi"], ["gu", "Gujarati"], ["bn", "Bengali"], ["pa", "Punjabi"], ["ur", "Urdu"], ["ar", "Arabic"], ["es", "Spanish"],
  ["fr", "French"], ["de", "German"], ["pt_BR", "Portuguese (Brazil)"], ["it", "Italian"], ["nl", "Dutch"], ["id", "Indonesian"], ["ja", "Japanese"],
  ["ko", "Korean"], ["ru", "Russian"], ["tr", "Turkish"], ["zh_CN", "Chinese"], ["th", "Thai"], ["vi", "Vietnamese"], ["pl", "Polish"], ["sw", "Swahili"],
].map(([code, name]) => ({ code: code!, name: name! }));

export const languageNameOf = (code: string | null | undefined): string => {
  const c = code || "en";
  return LANGUAGES.find((l) => l.code.toLowerCase() === c.replace(/-/g, "_").toLowerCase())?.name ?? c;
};

/** Languages the merchant can still add to a message: not one it already has (compared the way the api does: case and dash blind). */
export function addableLanguages(held: ReadonlyArray<string>): Array<{ code: string; name: string }> {
  const have = new Set(held.map((c) => c.replace(/-/g, "_").toLowerCase()));
  return LANGUAGES.filter((l) => !have.has(l.code.toLowerCase()));
}
