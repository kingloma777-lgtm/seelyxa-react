/**
 * Pure model for the dev-only settings studio.
 *
 * The manifest is the single source of truth for grouping: every `static/title`
 * row is a heading, `variant: "h4"` opens a section, other titles open a group,
 * and a trailing ` · HTML|CSS|JS` is that group's technology badge. Real
 * setting rows keep their exact id/type/value — this module only reads them.
 *
 * Nothing here touches React, the DOM or the network, so the grouping rules
 * can be unit-tested without a browser.
 */
import type { PreviewState, RawManifest } from '../../lib/devColorFields';

export type Tech = 'HTML' | 'CSS' | 'JS';
export type ControlKind =
  | 'switch'
  | 'select'
  | 'color'
  | 'text'
  | 'number'
  | 'range'
  | 'collection'
  | 'image'
  | 'video';

export interface StudioOption {
  label: string;
  value: string;
}

export interface StudioCondition {
  id: string;
  operation: string;
  value: unknown;
}

export interface StudioField {
  id: string;
  label: string;
  description: string;
  control: ControlKind;
  format: string;
  options: StudioOption[];
  min?: number;
  max?: number;
  step?: number;
  /** Suffix shown after a numeric value: `°`, `px`, `%`, `سطر`. */
  unit?: string;
  conditions: StudioCondition[];
  /** True when the manifest's conditions are not satisfied by the current state. */
  hidden: boolean;
  /** Manifest default, used by the reset action and the "customised" marker. */
  fallback: unknown;
  value: unknown;
  overridden: boolean;
}

export interface StudioGroup {
  key: string;
  title: string;
  tech: Tech | null;
  description: string;
  /** Settings a merchant rarely needs; surfaced with a chip, never hidden. */
  advanced: boolean;
  fields: StudioField[];
}

export interface StudioSection {
  key: string;
  title: string;
  description: string;
  groups: StudioGroup[];
}

interface ManifestRow {
  id?: string;
  type?: string;
  format?: string;
  value?: unknown;
  label?: string;
  description?: string | null;
  variant?: string;
  options?: { label?: unknown; value?: unknown }[];
  selected?: unknown;
  minimum?: number;
  maximum?: number;
  step?: number;
  conditions?: { id?: string; operation?: string; value?: unknown }[];
}

const BADGE = /\s*·\s*(HTML|CSS|JS)\s*$/;

/** Split the badge off a manifest heading without changing the label itself. */
export function parseHeading(raw: string): { title: string; tech: Tech | null } {
  const match = BADGE.exec(raw);
  if (!match) return { title: raw, tech: null };
  return { title: raw.slice(0, match.index).trimEnd(), tech: match[1] as Tech };
}

const asText = (raw: unknown): string => (typeof raw === 'string' ? raw : '');

function normalizeOptions(row: ManifestRow): StudioOption[] {
  const list = Array.isArray(row.options) ? row.options : [];
  const options = list.map((option) => ({
    label: asText(option.label),
    value: asText(option.value),
  }));
  if (options.length) return options;
  /* A few numeric fields describe their choices in `selected` only. */
  const selected = Array.isArray(row.selected) ? row.selected[0] : row.selected;
  if (selected && typeof selected === 'object' && 'value' in (selected as Record<string, unknown>)) {
    const value = asText((selected as Record<string, unknown>).value);
    return value ? [{ label: asText((selected as Record<string, unknown>).label) || value, value }] : [];
  }
  return [];
}

function defaultValue(row: ManifestRow): unknown {
  switch (row.type) {
    case 'boolean':
      return row.value === true;
    case 'items': {
      const selected = Array.isArray(row.selected) ? row.selected[0] : row.selected;
      if (selected && typeof selected === 'object' && 'value' in (selected as Record<string, unknown>)) {
        return asText((selected as Record<string, unknown>).value);
      }
      if (typeof selected === 'string') return selected;
      return normalizeOptions(row)[0]?.value ?? '';
    }
    case 'number':
      return typeof row.value === 'number' && Number.isFinite(row.value) ? row.value : 0;
    case 'collection':
      return Array.isArray(row.value) ? row.value : [];
    default:
      return asText(row.value);
  }
}

function controlOf(row: ManifestRow): ControlKind {
  if (row.type === 'boolean') return 'switch';
  if (row.type === 'items') return 'select';
  /* A number with declared bounds is a slider: the merchant can see where the
     value sits inside the range the theme accepts, instead of guessing whether
     37 is a lot. Unbounded numbers keep a plain box. */
  if (row.type === 'number') {
    return typeof row.minimum === 'number' && typeof row.maximum === 'number' ? 'range' : 'number';
  }
  if (row.type === 'collection') return 'collection';
  if (row.type === 'string' && row.format === 'color') return 'color';
  /* `format: "image"` is an UPLOADER in the hosted panel and was a bare text
     box here — which is why a merchant could not put a picture in. The kind
     only changes the widget; the value is still the plain URL string the
     hosted picker writes. */
  if (row.type === 'string' && row.format === 'image') return 'image';
  /* Video settings are URLs in Twilight, but a bare text box gives no hint
     that a clip is expected. Give them a URL field with a video preview. */
  if (row.type === 'string' && row.format === 'url' && /video/i.test(`${row.id ?? ''} ${row.label ?? ''}`)) {
    return 'video';
  }
  return 'text';
}

/**
 * The unit a numeric value is measured in.
 *
 * Twilight has no unit metadata — `number` is a bare integer — so the meaning
 * is carried by the id. Showing it next to the box is the difference between
 * "١٦٠" and "١٦٠ درجة", and it stops a merchant typing 160 into a pixel field
 * that tops out at 120.
 */
export function unitOf(id: string): string | undefined {
  if (/angle$/.test(id)) return '°';
  if (/opacity$/.test(id)) return '%';
  if (/lines$/.test(id)) return 'سطر';
  if (/(radius|width|height|gap|size|scale|blur|padding|offset|ring|pad_[xy])$/.test(id)) return 'px';
  return undefined;
}

/**
 * The URL out of an image value.
 *
 * The hosted picker writes a plain string, but a block field can arrive as a
 * picker array or a `{url, small_url}` object — the same three shapes
 * `imgSrc()` accepts. Reading them here keeps the preview honest instead of
 * rendering `[object Object]` in a thumbnail.
 */
export function imageValue(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) return imageValue(value[0]);
  if (value && typeof value === 'object') {
    const obj = value as { url?: unknown; small_url?: unknown; value?: unknown; src?: unknown };
    for (const candidate of [obj.url, obj.small_url, obj.value, obj.src]) {
      if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    }
  }
  return '';
}

/**
 * Text form of a setting value, used by the studio's free inputs.
 * Strings stay intact; everything else is shown as JSON so a merchant can edit
 * the exact value that will be saved rather than a coerced representation.
 */
export function serializeStudioValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined || value === null) return '';
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Parse what the merchant typed into a free input.
 *
 * Only the kinds that genuinely take free text reach this function: `text`,
 * `number` and the JSON editors. A closed set (`items`) is rendered as a
 * dropdown and never goes through here, because the whole point of a dropdown
 * is that an out-of-list value cannot be produced. Typed values keep their
 * type; everything else stays a string.
 */
export function parseStudioValue(
  raw: string,
  control: ControlKind
): { value: unknown; error: string } {
  const text = raw.trim();
  if (text === '') return { value: '', error: '' };

  if (control === 'switch') {
    if (text === 'true' || text === '1') return { value: true, error: '' };
    if (text === 'false' || text === '0') return { value: false, error: '' };
    return { value: raw, error: '' };
  }

  if (control === 'number' || control === 'range') {
    const parsed = Number(text);
    return Number.isFinite(parsed) ? { value: parsed, error: '' } : { value: raw, error: '' };
  }

  if (control === 'collection' || text.startsWith('[') || text.startsWith('{')) {
    try {
      return { value: JSON.parse(raw), error: '' };
    } catch {
      return { value: undefined, error: 'JSON غير صالح' };
    }
  }

  return { value: raw, error: '' };
}

/** What a condition points at: the other field's label and its option labels. */
export interface ConditionTarget {
  label: string;
  options: StudioOption[];
}

/**
 * "إعداد مشروط بقيم أخرى" is true and useless. A merchant looking at an image
 * field that paints nothing needs to know WHICH value unlocks it, so the note
 * is rendered as the sentence the manifest already knows:
 * «نوع خلفية الصفحة = صورة».
 */
export function describeConditions(
  conditions: StudioCondition[],
  targets: Record<string, ConditionTarget>
): string {
  const parts = conditions.map((condition) => {
    const target = targets[condition.id];
    const name = target?.label || condition.id;
    const raw = String(condition.value ?? '');
    const option = target?.options.find((entry) => entry.value === raw);
    const value = option?.label || raw || '(فارغ)';
    const operator = condition.operation === '!=' ? '≠' : condition.operation === '=' ? '=' : condition.operation;
    return `${name} ${operator} ${value}`;
  });
  return parts.join('، ');
}

/** Every real setting, indexed by id, for `describeConditions` to read. */
export function conditionTargets(manifest: RawManifest): Record<string, ConditionTarget> {
  const map: Record<string, ConditionTarget> = {};
  for (const row of (manifest.settings ?? []) as ManifestRow[]) {
    if (row.type === 'static' || !row.id) continue;
    map[row.id] = { label: row.label ?? row.id, options: normalizeOptions(row) };
  }
  return map;
}

/** JSON equality is enough here: these values are settings payloads, not Dates. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * Groups that reshape the design at a level most merchants never touch. They
 * stay visible — hiding them would make the panel look broken — but they carry
 * a chip so the default reading path skips them.
 */
const ADVANCED_GROUPS = new Set([
  'static-title-global-elements', // الأسطح والنصوص المستقلة
  'static-title-global-overlay', // تعتيم الطبقات
]);

/**
 * Do the manifest's conditions hold for the current state?
 *
 * The hosted editor hides a gated field until its gate matches; the local
 * studio used to render every field with a "appears when…" note, which meant
 * the panel showed a merchant settings the real editor would not. This mirrors
 * the platform instead.
 *
 * A condition pointing at an id the manifest does not carry is treated as
 * satisfied: showing a field that might be irrelevant is a smaller error than
 * silently hiding one that matters.
 */
export function matchesConditions(
  conditions: StudioCondition[],
  lookup: (id: string) => unknown
): boolean {
  return conditions.every((condition) => {
    const actual = lookup(condition.id);
    const equal =
      sameValue(actual, condition.value) || String(actual ?? '') === String(condition.value ?? '');
    return condition.operation === '!=' ? !equal : equal;
  });
}

function buildField(row: ManifestRow, state: PreviewState): StudioField {
  const id = row.id ?? '';
  const fallback = defaultValue(row);
  const saved = Object.prototype.hasOwnProperty.call(state.settings, id);
  const value = saved ? state.settings[id] : fallback;
  const control = controlOf(row);
  return {
    id,
    label: row.label ?? id,
    description: row.description ?? '',
    control,
    format: row.format ?? '',
    options: normalizeOptions(row),
    min: typeof row.minimum === 'number' ? row.minimum : undefined,
    max: typeof row.maximum === 'number' ? row.maximum : undefined,
    step: typeof row.step === 'number' ? row.step : undefined,
    unit: control === 'range' || control === 'number' ? unitOf(id) : undefined,
    conditions: (row.conditions ?? [])
      .filter((condition) => !!condition && typeof condition.id === 'string')
      .map((condition) => ({
        id: condition.id as string,
        operation: condition.operation ?? '=',
        value: condition.value,
      })),
    hidden: false,
    fallback,
    value,
    overridden: saved && !sameValue(value, fallback),
  };
}

/**
 * Read the manifest's headings and produce the panel's navigation tree.
 * A manifest without the new headings still yields one catch-all group, so an
 * older cached twilight.json cannot blank the panel.
 */
export function collectStudio(manifest: RawManifest, state: PreviewState): StudioSection[] {
  const sections: StudioSection[] = [];
  let section: StudioSection | null = null;
  let group: StudioGroup | null = null;
  let lastWasSection = false;

  for (const raw of (manifest.settings ?? []) as ManifestRow[]) {
    if (raw.type === 'static') {
      const text = asText(raw.value);
      if (raw.format === 'title') {
        const heading = parseHeading(text);
        if (raw.variant === 'h4') {
          section = { key: raw.id ?? heading.title, title: heading.title, description: '', groups: [] };
          sections.push(section);
          group = null;
          lastWasSection = true;
        } else {
          if (!section) {
            section = { key: '__other', title: 'عام', description: '', groups: [] };
            sections.push(section);
          }
          group = {
            key: raw.id ?? heading.title,
            title: heading.title,
            tech: heading.tech,
            description: '',
            advanced: ADVANCED_GROUPS.has(raw.id ?? ''),
            fields: [],
          };
          section.groups.push(group);
          lastWasSection = false;
        }
      } else if (raw.format === 'description') {
        if (lastWasSection && section) section.description += `${section.description ? '\n' : ''}${text}`;
        else if (group) group.description += `${group.description ? '\n' : ''}${text}`;
      }
      continue;
    }

    if (!raw.id) continue;
    if (!section) {
      section = { key: '__other', title: 'عام', description: '', groups: [] };
      sections.push(section);
    }
    if (!group) {
      group = {
        key: '__other-group',
        title: 'عام',
        tech: null,
        description: '',
        advanced: false,
        fields: [],
      };
      section.groups.push(group);
    }
    group.fields.push(buildField(raw, state));
  }

  /* Second pass: a condition can point at a field that appears later in the
     manifest, so every resolved value has to exist before any gate is read. */
  const resolved: Record<string, unknown> = {};
  for (const section of sections) {
    for (const entry of section.groups) {
      for (const field of entry.fields) resolved[field.id] = field.value;
    }
  }
  const lookup = (id: string) => resolved[id];

  for (const section of sections) {
    for (const entry of section.groups) {
      for (const field of entry.fields) {
        field.hidden = field.conditions.length > 0 && !matchesConditions(field.conditions, lookup);
      }
    }
  }

  return sections;
}

/** Set one preview setting without touching layout or any other key. */
export function withSettingValue(state: PreviewState, id: string, value: unknown): PreviewState {
  return { ...state, settings: { ...state.settings, [id]: value } };
}

/** Drop one key so the manifest default (or the saved store value) applies. */
export function withoutSettingValue(state: PreviewState, id: string): PreviewState {
  const settings = { ...state.settings };
  delete settings[id];
  return { ...state, settings };
}
