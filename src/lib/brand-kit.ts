import type {
  BrandPrefill,
  ColorRole,
  FontRole,
  KitColor,
  KitFont,
  KitGuideline,
  KitLogo,
  KitPayload,
  KitScope,
  KitSection,
  KitView,
  LogoForm,
} from "@/lib/api/brand-kit";

/**
 * Brand Kit page logic (Peakhour Drive B2): who may edit which scope, the editable draft and what it saves, and how a website pre-fill is
 * reviewed before it touches the draft. No React and no network here, so every rule is testable on its own.
 */

// ── Words ─────────────────────────────────────────────────────────────────────

/** The order a new logo takes the first free form in: the main mark first, then the ones an ad wants next. */
export const LOGO_FORMS: readonly { form: LogoForm; label: string }[] = [
  { form: "primary", label: "Main logo" },
  { form: "icon", label: "Icon" },
  { form: "light", label: "For light backgrounds" },
  { form: "dark", label: "For dark backgrounds" },
  { form: "wordmark", label: "Wordmark" },
  { form: "stacked", label: "Stacked" },
  { form: "monochrome", label: "One colour" },
];

/** One noun phrase per logo form, for a sentence: "Mark is now the logo for dark backgrounds". */
const LOGO_PHRASE: Record<LogoForm, string> = {
  primary: "the main logo",
  icon: "the icon",
  light: "the logo for light backgrounds",
  dark: "the logo for dark backgrounds",
  wordmark: "the wordmark",
  stacked: "the stacked logo",
  monochrome: "the one-colour logo",
};
export const logoFormPhrase = (form: LogoForm): string => LOGO_PHRASE[form];

export const COLOR_ROLES: readonly { role: ColorRole; label: string }[] = [
  { role: "primary", label: "Main colour" },
  { role: "secondary", label: "Second colour" },
  { role: "accent", label: "Accent" },
  { role: "neutral", label: "Neutral" },
  { role: "background", label: "Background" },
  { role: "text", label: "Text" },
];

export const FONT_ROLES: readonly { role: FontRole; label: string }[] = [
  { role: "heading", label: "Headings" },
  { role: "body", label: "Body text" },
  { role: "accent", label: "Accent" },
];

export const MAX_COLORS = 24;
export const MAX_LOGOS = 30;
export const MAX_FONTS = 12;
export const MAX_GUIDELINES = 20;
export const MAX_RULES = 12;
export const RULE_MIN = 3;
export const RULE_MAX = 200;

/** Four rules a merchant can start from: one tap adds it to the list (nothing is saved until the kit is). */
export const RULE_SUGGESTIONS: readonly string[] = [
  "Logo bottom right, never on the product",
  "No text inside the image",
  "Show the real pack, never a made-up label",
  "Use our brand colours",
];

export const logoFormLabel = (form: LogoForm): string => LOGO_FORMS.find((f) => f.form === form)?.label ?? form;
export const colorRoleLabel = (role: ColorRole): string => COLOR_ROLES.find((r) => r.role === role)?.label ?? role;
export const fontRoleLabel = (role: FontRole): string => FONT_ROLES.find((r) => r.role === role)?.label ?? role;

// ── Who may edit what ─────────────────────────────────────────────────────────

export interface KitPermissions {
  /** The organisation's kit changes every business in it: admin and owner. */
  canEditOrg: boolean;
  /** One business's own kit: editor and above. */
  canEditBusiness: boolean;
  /** The scopes this person may switch between, in the order shown. */
  scopes: KitScope[];
  /** The scope the page opens on: a person who can change the organisation's kit starts there, as the mock-up's "Shared with every business". */
  defaultScope: KitScope | null;
}

/** Mirrors the api: PUT /org is admin+, PUT /business is editor+. Anything else, including an unknown role, is read-only. */
export function kitPermissions(role: string | null | undefined): KitPermissions {
  const canEditOrg = role === "owner" || role === "admin";
  const canEditBusiness = canEditOrg || role === "editor";
  const scopes: KitScope[] = [...(canEditOrg ? (["org"] as const) : []), ...(canEditBusiness ? (["business"] as const) : [])];
  return { canEditOrg, canEditBusiness, scopes, defaultScope: scopes[0] ?? null };
}

export function scopeLabel(scope: KitScope, businessName: string): string {
  return scope === "org" ? "Every business" : businessName ? `Just ${businessName}` : "Just this business";
}

/** The pill beside the page's first line. */
export function scopePill(scope: KitScope, businessName: string): string {
  return scope === "org" ? "Shared with every business" : businessName ? `${businessName} only` : "This business only";
}

// ── The draft ─────────────────────────────────────────────────────────────────

export interface KitDraft {
  logos: KitLogo[];
  colors: KitColor[];
  fonts: KitFont[];
  guidelines: KitGuideline[];
  /** The written rules every picture follows. */
  rules: string[];
}

/** The editable copy of one scope's kit. A scope with no kit yet is an empty draft. */
export function draftFromView(view: KitView | null | undefined): KitDraft {
  if (!view) return { logos: [], colors: [], fonts: [], guidelines: [], rules: [] };
  return {
    logos: view.logos.map((l) => ({ ...l })),
    colors: view.colors.map((c) => ({ ...c })),
    fonts: view.fonts.map((f) => ({ ...f })),
    guidelines: view.guidelines.map((g) => ({ ...g })),
    rules: [...(view.rules ?? [])],
  };
}

/** What a save sends: every section, so a section the person emptied is cleared and not left behind. */
export function payloadFromDraft(d: KitDraft): KitPayload {
  return {
    logos: d.logos.map((l) => ({ mediaId: l.mediaId, form: l.form })),
    colors: d.colors.map((c) => ({ hex: c.hex, ...(c.role ? { role: c.role } : {}), ...(c.name ? { name: c.name } : {}) })),
    fonts: d.fonts.map((f) => ({ mediaId: f.mediaId, role: f.role, ...(f.family ? { family: f.family } : {}) })),
    guidelineMediaIds: d.guidelines.map((g) => g.mediaId),
    rules: [...d.rules],
  };
}

/** True when saving would change nothing: the person has not edited, or edited back. */
export function draftIsSaved(draft: KitDraft, saved: KitDraft): boolean {
  return JSON.stringify(payloadFromDraft(draft)) === JSON.stringify(payloadFromDraft(saved));
}

export function draftIsEmpty(d: KitDraft): boolean {
  return d.logos.length + d.colors.length + d.fonts.length + d.guidelines.length + d.rules.length === 0;
}

/** "#abc", "ABC" and "#AABBCC" all become "#aabbcc"; anything else is not a colour. */
export function normalizeHex(input: string): string | undefined {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!m) return undefined;
  const h = m[1]!.toLowerCase();
  return "#" + (h.length === 3 ? [...h].map((c) => c + c).join("") : h);
}

export type AddResult<T> = { ok: true; draft: T } | { ok: false; reason: string };

export function addColor(draft: KitDraft, input: string, role?: ColorRole): AddResult<KitDraft> {
  const hex = normalizeHex(input);
  if (!hex) return { ok: false, reason: "That is not a colour. Use six letters and numbers, like #1f4d3f." };
  if (draft.colors.some((c) => c.hex === hex)) return { ok: false, reason: `${hex} is already in the kit.` };
  if (draft.colors.length >= MAX_COLORS) return { ok: false, reason: `A kit holds up to ${MAX_COLORS} colours.` };
  return { ok: true, draft: { ...draft, colors: [...draft.colors, { hex, ...(role ? { role } : {}) }] } };
}

/** The first form no logo has yet, so a second logo does not silently become a second "Primary". Falls back to the last form. */
export function firstFreeLogoForm(draft: KitDraft): LogoForm {
  const taken = new Set(draft.logos.map((l) => l.form));
  return (LOGO_FORMS.find((f) => !taken.has(f.form)) ?? LOGO_FORMS[LOGO_FORMS.length - 1]!).form;
}

export function addLogo(draft: KitDraft, logo: Omit<KitLogo, "form"> & { form?: LogoForm }): AddResult<KitDraft> {
  if (draft.logos.length >= MAX_LOGOS) return { ok: false, reason: `A kit holds up to ${MAX_LOGOS} logos.` };
  if (draft.logos.some((l) => l.mediaId === logo.mediaId)) return { ok: false, reason: `${logo.name || "That file"} is already a logo in this kit.` };
  return { ok: true, draft: { ...draft, logos: [...draft.logos, { ...logo, form: logo.form ?? firstFreeLogoForm(draft) }] } };
}

export function addFont(draft: KitDraft, font: Omit<KitFont, "role"> & { role?: FontRole }): AddResult<KitDraft> {
  if (draft.fonts.length >= MAX_FONTS) return { ok: false, reason: `A kit holds up to ${MAX_FONTS} fonts.` };
  if (draft.fonts.some((f) => f.mediaId === font.mediaId)) return { ok: false, reason: "That font is already in this kit." };
  const taken = new Set(draft.fonts.map((f) => f.role));
  const role = font.role ?? FONT_ROLES.find((r) => !taken.has(r.role))?.role ?? "accent";
  return { ok: true, draft: { ...draft, fonts: [...draft.fonts, { ...font, role }] } };
}

export function addGuideline(draft: KitDraft, g: KitGuideline): AddResult<KitDraft> {
  if (draft.guidelines.length >= MAX_GUIDELINES) return { ok: false, reason: `A kit holds up to ${MAX_GUIDELINES} guideline files.` };
  if (draft.guidelines.some((x) => x.mediaId === g.mediaId)) return { ok: false, reason: `${g.name} is already in this kit.` };
  return { ok: true, draft: { ...draft, guidelines: [...draft.guidelines, g] } };
}

export function removeAt<T>(list: readonly T[], index: number): T[] {
  return list.filter((_, i) => i !== index);
}

// ── Rules every picture follows ───────────────────────────────────────────────

/**
 * A written rule is one plain sentence: not blank or padded, no double quote (straight or curly), no line break, tab or other vertical whitespace. The same classes
 * the api and the database check, spelt out (JavaScript and PCRE read \\s and \\v differently), so a rule that would be refused never reaches Save.
 */
const RULE_SPACES = "\\x20\\t\\n\\x0b\\f\\r\\u00a0\\u0085\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff";
const RULE_QUOTES = '"\\u201c\\u201d';
const RULE_BREAKS = "\\t\\n\\x0b\\f\\r\\u0085\\u2028\\u2029";
export const RULE_PATTERN = new RegExp(`^[^${RULE_SPACES}${RULE_QUOTES}](?:[^${RULE_QUOTES}${RULE_BREAKS}]*[^${RULE_SPACES}${RULE_QUOTES}])?$`);
/** The api's own words for a refused rule. */
export const RULE_PLAIN = "A rule is one plain sentence: no line breaks and no double quotes.";

/** Add one written rule. Trimmed; 3 to 200 characters; one plain sentence; no twin of one already there (case aside); at most 12. */
export function addRule(draft: KitDraft, text: string): AddResult<KitDraft> {
  const typed = text.trim();
  if (typed.length >= RULE_MIN && !RULE_PATTERN.test(typed)) return { ok: false, reason: RULE_PLAIN };
  const rule = typed.replace(/ {2,}/g, " ");
  if (rule.length < RULE_MIN) return { ok: false, reason: `A rule needs at least ${RULE_MIN} characters.` };
  if (rule.length > RULE_MAX) return { ok: false, reason: `A rule can be up to ${RULE_MAX} characters. This one is ${rule.length}.` };
  if (draft.rules.some((r) => r.toLowerCase() === rule.toLowerCase())) return { ok: false, reason: "That rule is already in the list." };
  if (draft.rules.length >= MAX_RULES) return { ok: false, reason: `A kit holds up to ${MAX_RULES} rules.` };
  return { ok: true, draft: { ...draft, rules: [...draft.rules, rule] } };
}

/** The suggestions not already used, so a tapped one leaves the list. */
export function openSuggestions(draft: KitDraft): string[] {
  const have = new Set(draft.rules.map((r) => r.toLowerCase()));
  return RULE_SUGGESTIONS.filter((r) => !have.has(r.toLowerCase()));
}

/** A logo for dark backgrounds is missing: the kit has logos, and none of them is the dark form. A kit with no logo at all says "add a logo" elsewhere. */
export function missingDarkLogo(draft: KitDraft): boolean {
  return draft.logos.length > 0 && !draft.logos.some((l) => l.form === "dark");
}

// ── What a save changes, in words ─────────────────────────────────────────────

const colourLabel = (c: KitColor): string => c.name?.trim() || c.hex;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Each change between the saved kit and the draft, one short sentence apiece: the confirm lists them, so nobody saves a surprise. */
export function kitChanges(draft: KitDraft, saved: KitDraft): string[] {
  const out: string[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  // logos
  const savedLogos = new Map(saved.logos.map((l) => [l.mediaId, l]));
  const logoIds = new Set(draft.logos.map((l) => l.mediaId));
  const addedLogos = draft.logos.filter((l) => !savedLogos.has(l.mediaId));
  const removedLogos = saved.logos.filter((l) => !logoIds.has(l.mediaId));
  if (addedLogos.length) out.push(`${plural(addedLogos.length, "logo", "logos")} added`);
  if (removedLogos.length) out.push(`${plural(removedLogos.length, "logo", "logos")} removed`);
  for (const l of draft.logos) {
    const was = savedLogos.get(l.mediaId);
    if (was && was.form !== l.form) out.push(`${l.name} is now ${logoFormPhrase(l.form)}`);
  }
  // colours
  const savedColours = new Map(saved.colors.map((c) => [c.hex, c]));
  const colourHexes = new Set(draft.colors.map((c) => c.hex));
  for (const c of draft.colors) {
    const was = savedColours.get(c.hex);
    if (!was) out.push(`${colourLabel(c)} added`);
    else if (was.role !== c.role) out.push(c.role ? `${colourLabel(c).replace(/^./, (x) => x.toLowerCase())} is now the ${lower(colorRoleLabel(c.role))}` : `${colourLabel(c)} has no role now`);
    else if ((was.name ?? "") !== (c.name ?? "")) out.push(`${c.hex} is now called ${c.name || "nothing"}`);
  }
  for (const c of saved.colors) if (!colourHexes.has(c.hex)) out.push(`${colourLabel(c)} removed`);
  // fonts, documents
  const fontIds = new Set(draft.fonts.map((f) => f.mediaId));
  const savedFonts = new Map(saved.fonts.map((f) => [f.mediaId, f]));
  const fa = draft.fonts.filter((f) => !savedFonts.has(f.mediaId)).length;
  const fr = saved.fonts.filter((f) => !fontIds.has(f.mediaId)).length;
  if (fa) out.push(`${plural(fa, "font", "fonts")} added`);
  if (fr) out.push(`${plural(fr, "font", "fonts")} removed`);
  for (const f of draft.fonts) {
    const was = savedFonts.get(f.mediaId);
    if (was && was.role !== f.role) out.push(`${f.family ?? "A font"} is now used for ${lower(fontRoleLabel(f.role))}`);
  }
  const docIds = new Set(draft.guidelines.map((g) => g.mediaId));
  const savedDocs = new Set(saved.guidelines.map((g) => g.mediaId));
  const da = draft.guidelines.filter((g) => !savedDocs.has(g.mediaId)).length;
  const dr = saved.guidelines.filter((g) => !docIds.has(g.mediaId)).length;
  if (da) out.push(`${plural(da, "document", "documents")} added`);
  if (dr) out.push(`${plural(dr, "document", "documents")} removed`);
  // rules
  const ruleSet = new Set(draft.rules);
  const savedRules = new Set(saved.rules);
  const ra = draft.rules.filter((r) => !savedRules.has(r)).length;
  const rr = saved.rules.filter((r) => !ruleSet.has(r)).length;
  if (ra) out.push(`${plural(ra, "rule", "rules")} added`);
  if (rr) out.push(`${plural(rr, "rule", "rules")} removed`);
  // Something differs but nothing above says what: the lists were put in another order.
  if (out.length === 0 && !draftIsSaved(draft, saved)) out.push("The order changed");
  return out;
}

/** The sentence in the Save confirm: how many changes, what they are, and who they reach. */
export function saveSummary(changes: string[], audience: string): string {
  const n = changes.length;
  const list = changes.length > 4 ? `${changes.slice(0, 4).join("; ")}; and ${changes.length - 4} more` : changes.join("; ");
  return `${n === 1 ? "1 change" : `${n} changes`}: ${list}. It changes the kit for ${audience}.`;
}

/** Who a save reaches: "every business, Kochi and Bengaluru" for the organisation's kit, the one business for its own. */
export function savedFor(scope: KitScope, businessName: string, allNames: string[]): string {
  if (scope === "business") return businessName || "this business";
  const names = allNames.filter(Boolean);
  if (names.length <= 1) return "every business";
  return `every business, ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Google Performance Max takes PNG and JPEG logos only. Said before the person finds it out from a refused campaign. */
export function logoAdWarning(draft: KitDraft): string | null {
  if (draft.logos.length === 0) return null;
  const raster = draft.logos.some((l) => l.mimeType === "image/png" || l.mimeType === "image/jpeg");
  return raster ? null : "Google ads take a PNG or JPEG logo, and every logo here is another format. Add a PNG version to run Google ads.";
}

// ── What a scope shows when it is empty ───────────────────────────────────────

export type SectionKey = "logos" | "colors" | "fonts" | "guidelines" | "rules";
const SECTION_OF: Record<SectionKey, KitSection> = { logos: "logos", colors: "colors", fonts: "fonts", guidelines: "guidelineMediaIds", rules: "rules" };

/**
 * Where a section's content comes from, in words, for the scope being edited. A business section left empty follows the organisation's kit
 * (the api resolves per section); the editor says so, instead of showing an empty box that reads as "nothing".
 */
export function inheritNote(scope: KitScope, section: SectionKey, draft: KitDraft, effective: KitView | null): string | null {
  if (scope !== "business" || draft[section].length > 0 || !effective) return null;
  return effective.from?.[SECTION_OF[section]] === "org" ? "Following the organisation's kit. Add your own to replace it." : null;
}

// ── Website pre-fill, reviewed before it touches anything ─────────────────────

export interface PrefillSelection {
  colors: string[];
  logos: string[];
}

/** Colours start ticked and the first two logos too: the person unticks what is wrong, and nothing is added until they confirm. */
export function initialSelection(p: BrandPrefill): PrefillSelection {
  return { colors: p.colors.map((c) => c.hex), logos: p.logos.slice(0, 2).map((l) => l.url) };
}

export function toggled(list: readonly string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function selectionCount(s: PrefillSelection): number {
  return s.colors.length + s.logos.length;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function prefillSummary(p: BrandPrefill): string {
  const host = hostOf(p.websiteUrl);
  const parts = [
    p.colors.length ? `${p.colors.length} ${p.colors.length === 1 ? "colour" : "colours"}` : "",
    p.logos.length ? `${p.logos.length} ${p.logos.length === 1 ? "logo" : "logos"}` : "",
    p.fontFamilies.length ? `${p.fontFamilies.length} ${p.fontFamilies.length === 1 ? "font" : "fonts"}` : "",
  ].filter(Boolean);
  if (parts.length === 0) return `We could not find a logo, colour or font on ${host}. You can add them yourself.`;
  return `We found ${parts.join(", ").replace(/, ([^,]*)$/, " and $1")} on ${host}. Keep what looks right.`;
}

/** The words shown for a suggested colour, from where it was found. */
export function colorSourceLabel(source: BrandPrefill["colors"][number]["source"]): string {
  return source === "theme-color" ? "Your site's theme colour" : source === "css-variable" ? "A named brand colour" : "Used a lot on your site";
}

export function logoSourceLabel(source: BrandPrefill["logos"][number]["source"]): string {
  return source === "img-logo" ? "Your site's logo" : source === "apple-touch-icon" ? "Home-screen icon" : source === "icon" ? "Browser tab icon" : "Share image";
}

function nameFromUrl(url: string): string {
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
    return decodeURIComponent(last).replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[-_]+/g, " ").trim() || hostOf(url);
  } catch {
    return hostOf(url);
  }
}

/**
 * Fold the ticked suggestions into a draft. A colour already in the kit is skipped, never doubled. A logo goes in only if it was imported
 * (`imported` maps a suggested URL to the Drive file the api made of it), so a logo whose import failed is left out, not half added.
 */
export function mergePrefill(
  draft: KitDraft,
  p: BrandPrefill,
  selection: PrefillSelection,
  imported: ReadonlyMap<string, { mediaId: string; publicUrl: string; mimeType: string }>,
): KitDraft {
  let next = draft;
  for (const c of p.colors) {
    if (!selection.colors.includes(c.hex)) continue;
    const r = addColor(next, c.hex, c.role);
    if (r.ok) next = r.draft;
  }
  for (const l of p.logos) {
    if (!selection.logos.includes(l.url)) continue;
    const file = imported.get(l.url);
    if (!file) continue;
    // The type is the api's own (it sniffed the bytes), never a guess from the address: a guess of "png" would hide the Google-ads warning.
    const r = addLogo(next, { mediaId: file.mediaId, url: file.publicUrl, mimeType: file.mimeType, name: nameFromUrl(l.url) });
    if (r.ok) next = r.draft;
  }
  return next;
}

/** Fonts the site loads, as a plain hint: the kit holds font files, not family names. */
export function fontHint(p: BrandPrefill | null | undefined): string | null {
  if (!p || p.fontFamilies.length === 0) return null;
  const f = p.fontFamilies;
  const names = f.length === 1 ? f[0]! : `${f.slice(0, -1).join(", ")} and ${f[f.length - 1]}`;
  return `Your website uses ${names}. Add the font files you are licensed to use and ads will match.`;
}

// ── Voice ─────────────────────────────────────────────────────────────────────

export interface VoiceLines {
  tone: string | null;
  uses: string[];
  avoids: string[];
  headline: string | null;
}

/** The Voice card shows what the Brand Voice already holds; the kit keeps no copy of it. */
export function voiceSummary(v: { tone?: string; vocabulary?: string[]; avoidTerms?: string[]; sampleHeadlines?: string[] } | null | undefined): VoiceLines {
  return {
    tone: v?.tone?.trim() || null,
    uses: (v?.vocabulary ?? []).slice(0, 8),
    avoids: (v?.avoidTerms ?? []).slice(0, 8),
    headline: v?.sampleHeadlines?.[0]?.trim() || null,
  };
}

export function voiceIsEmpty(v: VoiceLines): boolean {
  return !v.tone && v.uses.length === 0 && v.avoids.length === 0 && !v.headline;
}

// -- Editing the voice ---------------------------------------------------------

/** The bounds the api and the schema hold: a tone of 512, words of 128, headlines of 512, 30 of each list. */
export const VOICE_LIMITS = { tone: 512, word: 128, headline: 512, items: 30 } as const;

/** The editor's text boxes: one entry per line, in all three lists. A comma is part of an entry ("free, guaranteed" is one phrase), never a separator. */
export interface VoiceForm {
  tone: string;
  vocabulary: string;
  avoidTerms: string;
  sampleHeadlines: string;
}

const NL = String.fromCharCode(10);

export function voiceFormFrom(v: { tone?: string; vocabulary?: string[]; avoidTerms?: string[]; sampleHeadlines?: string[] } | null | undefined): VoiceForm {
  return {
    tone: v?.tone ?? "",
    vocabulary: (v?.vocabulary ?? []).join(NL),
    avoidTerms: (v?.avoidTerms ?? []).join(NL),
    sampleHeadlines: (v?.sampleHeadlines ?? []).join(NL),
  };
}

/** The entries of a form, trimmed and de-duplicated, with no limit applied (what was SAVED may already be over one a person is now shortening). */
function parts(f: VoiceForm): { tone: string; vocabulary: string[]; avoidTerms: string[]; sampleHeadlines: string[] } {
  return { tone: f.tone.trim(), vocabulary: lines(f.vocabulary), avoidTerms: lines(f.avoidTerms), sampleHeadlines: lines(f.sampleHeadlines) };
}

function lines(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(/\n/)) {
    const t = part.trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

export type VoiceCheck = { ok: true; payload: { tone: string; vocabulary: string[]; avoidTerms: string[]; sampleHeadlines: string[] } } | { ok: false; reason: string };

/** What a save sends, or why not. Every field is sent, so a box the person emptied is cleared and not left behind. */
export function voicePayloadFromForm(f: VoiceForm): VoiceCheck {
  const tone = f.tone.trim();
  if (tone.length > VOICE_LIMITS.tone) return { ok: false, reason: `The tone can be up to ${VOICE_LIMITS.tone} characters. It is ${tone.length} now.` };
  const lists: Array<[keyof Omit<VoiceForm, "tone">, string, number]> = [
    ["vocabulary", "Words we use", VOICE_LIMITS.word],
    ["avoidTerms", "Words we avoid", VOICE_LIMITS.word],
    ["sampleHeadlines", "Sounds like", VOICE_LIMITS.headline],
  ];
  const out = { tone, vocabulary: [] as string[], avoidTerms: [] as string[], sampleHeadlines: [] as string[] };
  for (const [key, label, max] of lists) {
    const items = lines(f[key]);
    if (items.length > VOICE_LIMITS.items) return { ok: false, reason: `${label} can hold up to ${VOICE_LIMITS.items}. There are ${items.length}.` };
    const long = items.find((i) => i.length > max);
    if (long) return { ok: false, reason: `In ${label}, "${long.slice(0, 24)}..." is over ${max} characters.` };
    out[key] = items;
  }
  return { ok: true, payload: out };
}

/**
 * Only the fields the person changed, so a save cannot overwrite a field someone else edited meanwhile. Empty object when nothing changed;
 * undefined when the form is not valid (the caller shows `voicePayloadFromForm`'s reason).
 */
export function voiceChanges(form: VoiceForm, saved: VoiceForm): Partial<{ tone: string; vocabulary: string[]; avoidTerms: string[]; sampleHeadlines: string[] }> | undefined {
  const next = voicePayloadFromForm(form);
  if (!next.ok) return undefined;
  // `saved` may hold more than a person may now enter (the website read has no list limit): it is compared as it is, not re-validated.
  const before = parts(saved);
  const out: Record<string, unknown> = {};
  for (const k of ["tone", "vocabulary", "avoidTerms", "sampleHeadlines"] as const) {
    if (JSON.stringify(next.payload[k]) !== JSON.stringify(before[k])) out[k] = next.payload[k];
  }
  return out;
}

/** True when saving would change nothing. */
export function voiceFormIsSaved(f: VoiceForm, saved: VoiceForm): boolean {
  const a = voicePayloadFromForm(f);
  const b = voicePayloadFromForm(saved);
  return a.ok && b.ok && JSON.stringify(a.payload) === JSON.stringify(b.payload);
}

// ── Errors ────────────────────────────────────────────────────────────────────

/**
 * The api's messages are plain English and safe to show; a rate limit gets a line of ours so it reads the same wherever it appears. Only an
 * error that came from the api (it has a string `code` and a numeric `status`, as `ApiError` does) is quoted: "Failed to fetch" and
 * "Unexpected token <" are the browser's words, not ours, and get the fallback.
 */
export function kitErrorMessage(err: unknown, fallback = "That did not work. Try again."): string {
  const e = err as { status?: unknown; code?: unknown; message?: unknown } | null;
  const fromApi = typeof e?.code === "string" && typeof e?.status === "number";
  if (fromApi && e?.status === 429) return "That is a lot of website reads in a short time. Wait a few seconds and try again.";
  if (fromApi && e?.code === "NO_WEBSITE") return "This business has no website address on file, so there is nothing to read.";
  if (fromApi && typeof e?.message === "string" && e.message.trim()) return e.message;
  return fallback;
}

/** A file size for a list row. Kept here, not borrowed from the Drive page's helpers, so the kit does not move when that page does. */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return mb < 1024 ? `${mb.toFixed(1)} MB` : `${(mb / 1024).toFixed(2)} GB`;
}

/** One line for logos that could not be brought in, so a half-finished pre-fill says what is missing and why. */
export function prefillFailureNotice(failures: readonly { message: string }[]): string | undefined {
  if (failures.length === 0) return undefined;
  const first = failures[0]!.message.replace(/[.\s]+$/, "");
  return failures.length === 1 ? `One logo could not be added: ${first}.` : `${failures.length} logos could not be added. The first said: ${first}.`;
}
