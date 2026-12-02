import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { RawManifest } from '../../app/lib/devColorFields';
import { emptyState, toState } from '../../app/lib/devColorFields';
import {
  collectStudio,
  conditionTargets,
  describeConditions,
  imageValue,
  parseHeading,
  parseStudioValue,
  serializeStudioValue,
  withSettingValue,
  withoutSettingValue,
} from '../../app/components/dev/settingsStudioFields';

/**
 * The dev settings studio has one job: present every merchant setting exactly
 * once, under the heading and technology the manifest declares, without
 * inventing or dropping a key. These tests read the real twilight.json so a
 * future edit that loses a field or mislabels a badge fails here.
 */

const root = path.resolve(__dirname, '../..');
const manifest = JSON.parse(readFileSync(path.join(root, 'twilight.json'), 'utf8')) as RawManifest;
const realFields = (manifest.settings ?? []).filter((entry) => entry.type !== 'static');
const state = toState({
  enabled: true,
  settings: Object.fromEntries(realFields.map((field) => [field.id, field.value])),
  layout: [],
});

describe('parseHeading', () => {
  it('strips one trailing technology badge and keeps the Arabic label', () => {
    expect(parseHeading('الهوية والألوان · CSS')).toEqual({ title: 'الهوية والألوان', tech: 'CSS' });
    expect(parseHeading('الميجا منيو · HTML')).toEqual({ title: 'الميجا منيو', tech: 'HTML' });
    expect(parseHeading('السلوك والتفاعل · JS')).toEqual({ title: 'السلوك والتفاعل', tech: 'JS' });
  });

  it('leaves a heading with no badge untouched', () => {
    expect(parseHeading('كارت المنتج')).toEqual({ title: 'كارت المنتج', tech: null });
  });
});

describe('manifest grouping', () => {
  const sections = collectStudio(manifest, state);

  it('places every real setting exactly once, in its original shape', () => {
    const placed = sections.flatMap((section) =>
      section.groups.flatMap((group) => group.fields.map((field) => ({ id: field.id, field })))
    );
    const ids = placed.map((entry) => entry.id);
    expect(ids.length).toBe(realFields.length);
    expect(new Set(ids).size).toBe(ids.length);
    for (const original of realFields) {
      expect(ids).toContain(original.id);
      const field = placed.find((entry) => entry.id === original.id)?.field;
      expect(field?.label).toBe(original.label);
      expect(field?.control).toBeDefined();
    }
  });

  it('gives every group one technology badge of a known kind', () => {
    const groups = sections.flatMap((section) => section.groups);
    expect(groups.length).toBeGreaterThan(8);
    for (const group of groups) {
      expect(['HTML', 'CSS', 'JS']).toContain(group.tech);
      expect(group.title).not.toMatch(/·\s*(HTML|CSS|JS)/);
    }
  });

  it('keeps the footer in one designed group instead of four headings', () => {
    const footer = sections.find((section) => section.title === 'الفوتر');
    expect(footer?.groups).toHaveLength(1);
    expect(footer?.groups[0].title).toBe('الإعدادات');
    expect(footer?.groups[0].tech).toBe('CSS');
    // 18 = the engine's two keys, the nine component-level decisions, the four
    // trust-badge controls (two switches, two typed fallbacks) and the three
    // newsletter controls (switch, heading, collector URL).
    expect(footer?.groups[0].fields).toHaveLength(18);
  });

  it('uses h4 rows as sections and keeps every group under one', () => {
    const headings = (manifest.settings ?? []).filter(
      (entry) => entry.type === 'static' && entry.format === 'title'
    );
    expect(headings.filter((entry) => entry.variant === 'h4').length).toBe(sections.length);
    expect(sections.every((section) => section.title.length > 0)).toBe(true);
  });

  it('derives the control from the manifest type and format', () => {
    const fields = sections.flatMap((section) => section.groups.flatMap((group) => group.fields));
    const control = (id: string) => fields.find((field) => field.id === id)?.control;
    expect(control('enable_cart_drawer')).toBe('switch');
    expect(control('header_shape')).toBe('select');
    expect(control('global_accent_color')).toBe('color');
    /* Bounded number → slider; unbounded number → plain box. */
    expect(control('header_nav_gap')).toBe('range');
    expect(control('footer_gap')).toBe('number');
    expect(control('curtain_slots')).toBe('collection');
  });

  /**
   * `format: "image"` is an uploader in the hosted panel. The studio used to
   * fall through to a bare text box, which is exactly why a merchant could not
   * put a picture in from the preview panel. Every image field must reach the
   * image widget, not only the one that prompted the fix.
   */
  it('gives video URL fields a video control, never a bare text box', () => {
    const fields = sections.flatMap((section) => section.groups.flatMap((group) => group.fields));
    const videoIds = realFields
      .filter((entry) => entry.format === 'url' && /video/i.test(entry.id ?? ''))
      .map((entry) => entry.id);
    expect(videoIds).toContain('global_bg_video');
    expect(videoIds).toContain('global_bg_scroll_video');
    for (const id of videoIds) {
      expect(fields.find((field) => field.id === id)?.control, id).toBe('video');
    }
  });

  it('gives every image field an image control, never a text box', () => {
    const fields = sections.flatMap((section) => section.groups.flatMap((group) => group.fields));
    const imageIds = realFields
      .filter((entry) => entry.format === 'image')
      .map((entry) => entry.id);
    expect(imageIds).toContain('global_bg_image');
    expect(imageIds.length).toBeGreaterThanOrEqual(4);
    for (const id of imageIds) {
      expect(fields.find((field) => field.id === id)?.control, id).toBe('image');
    }
  });
});

describe('image values', () => {
  it('reads the string the hosted picker writes', () => {
    expect(imageValue('https://cdn.salla.sa/store/bg.jpg')).toBe('https://cdn.salla.sa/store/bg.jpg');
    expect(imageValue('  /images/bg.jpg  ')).toBe('/images/bg.jpg');
  });

  it('reads the object and array shapes a block field can arrive in', () => {
    expect(imageValue({ url: 'https://cdn/x.jpg', alt: 'x' })).toBe('https://cdn/x.jpg');
    expect(imageValue([{ small_url: 'https://cdn/s.jpg' }])).toBe('https://cdn/s.jpg');
    expect(imageValue({ value: 'https://cdn/v.jpg' })).toBe('https://cdn/v.jpg');
  });

  it('returns an empty string for anything that is not a picture', () => {
    expect(imageValue(undefined)).toBe('');
    expect(imageValue(null)).toBe('');
    expect(imageValue('')).toBe('');
    expect(imageValue({})).toBe('');
    expect(imageValue(42)).toBe('');
  });
});

describe('conditional fields explain themselves', () => {
  const targets = conditionTargets(manifest);

  it('names the field and the option that unlocks it', () => {
    const field = collectStudio(manifest, state)
      .flatMap((section) => section.groups)
      .flatMap((group) => group.fields)
      .find((item) => item.id === 'global_bg_image');
    expect(field?.conditions.length).toBe(1);
    const text = describeConditions(field!.conditions, targets);
    /* The sentence a merchant needs: which field, which value. Read the label
       from the manifest rather than pinning one phrasing — the label was
       shortened from «نوع خلفية الصفحة» to «نوع الخلفية» because the field
       already sits inside the «خلفية الصفحة» group, and a test that hardcodes
       the old wording fails on a rename that improves the panel. */
    const gate = (manifest.settings ?? []).find((s) => s.id === 'global_bg_type')!;
    expect(text).toContain(String(gate.label));
    expect(text).toContain('صورة');
    expect(text).toContain('=');
    // and it must never fall back to the raw id
    expect(text).not.toContain('global_bg_type');
  });

  it('falls back to the raw id when the target is unknown', () => {
    expect(
      describeConditions([{ id: 'missing_field', operation: '=', value: 'x' }], targets)
    ).toBe('missing_field = x');
  });
});

describe('control types', () => {
  const source = readFileSync(path.join(root, 'app/components/dev/SettingsStudio.tsx'), 'utf8');
  const all = collectStudio(manifest, state).flatMap((section) =>
    section.groups.flatMap((group) => group.fields)
  );

  /**
   * A closed set is a dropdown. The panel used to render it as a free text box
   * so any value could be typed for debugging — which also meant `semibold`
   * could be written into a field that only understands `theme|600|700|800`
   * and be saved to the store as-is.
   */
  it('renders a real dropdown for enumerated settings', () => {
    expect(source).toMatch(/<select[\s\S]{0,240}className="ss-input ss-select"/);
    expect(source).not.toMatch(/<datalist[\s>]/);
    expect(source).not.toMatch(/القيم المعروفة/);
  });

  it('gives every enumerated setting at least two real choices', () => {
    const selects = all.filter((field) => field.control === 'select');
    expect(selects.length).toBeGreaterThan(0);
    for (const field of selects) {
      expect(field.options.length, `${field.id} has one option`).toBeGreaterThan(1);
      for (const option of field.options) {
        expect(option.value, `${field.id} has an option with no value`).not.toBe('');
        expect(option.label, `${field.id}:${option.value} has no Arabic label`).not.toBe('');
      }
    }
  });

  it('a toggle is a toggle, not a text box that accepts true/false', () => {
    const switchBlock = source.slice(source.indexOf("case 'switch'"), source.indexOf("case 'color'"));
    expect(switchBlock).toMatch(/role="switch"/);
    expect(switchBlock).not.toMatch(/type="text"/);
  });

  it('shows any value as editable text where text is the right control', () => {
    expect(serializeStudioValue('strong')).toBe('strong');
    expect(serializeStudioValue(18)).toBe('18');
    expect(serializeStudioValue(true)).toBe('true');
    expect(serializeStudioValue([1, 2])).toBe('[1,2]');
    expect(serializeStudioValue(null)).toBe('');
  });

  it('keeps the typed type where the field has one', () => {
    expect(parseStudioValue('true', 'switch')).toEqual({ value: true, error: '' });
    expect(parseStudioValue('0', 'switch')).toEqual({ value: false, error: '' });
    expect(parseStudioValue('42', 'number')).toEqual({ value: 42, error: '' });
    expect(parseStudioValue('42', 'range')).toEqual({ value: 42, error: '' });
    expect(parseStudioValue('auto', 'number')).toEqual({ value: 'auto', error: '' });
    expect(parseStudioValue('[1,2]', 'collection')).toEqual({ value: [1, 2], error: '' });
  });

  it('reports invalid JSON instead of writing a broken value', () => {
    expect(parseStudioValue('[1,', 'collection').error).toBe('JSON غير صالح');
    expect(parseStudioValue('{oops', 'collection').error).toBe('JSON غير صالح');
  });
});

describe('basic vs advanced', () => {
  it('marks only the groups a merchant rarely needs', () => {
    const advanced = collectStudio(manifest, state)
      .flatMap((section) => section.groups)
      .filter((group) => group.advanced)
      .map((group) => group.title);
    expect(advanced).toEqual(['الأسطح والنصوص المستقلة', 'الطبقات والتعتيم']);
  });

  it('never hides an advanced group, only labels it', () => {
    const groups = collectStudio(manifest, state).flatMap((section) => section.groups);
    expect(groups.filter((group) => group.advanced).every((group) => group.fields.length > 0)).toBe(
      true
    );
  });
});

describe('setting values', () => {
  it('lets a saved empty value win over the manifest default', () => {
    const preview = toState({ enabled: true, settings: { global_accent_color: '' }, layout: [] });
    const field = collectStudio(manifest, preview)
      .flatMap((section) => section.groups)
      .flatMap((group) => group.fields)
      .find((item) => item.id === 'global_accent_color');
    expect(field?.value).toBe('');
    expect(field?.overridden).toBe(true);
  });

  it('writes and drops one key without touching layout or siblings', () => {
    const base = emptyState();
    base.settings = { a: 1, b: 2 };
    base.layout = [{ id: 'hero', path: 'hero', fields: { title: 'x' } }];
    const written = withSettingValue(base, 'a', 9);
    expect(written.settings).toEqual({ a: 9, b: 2 });
    expect(written.layout).toBe(base.layout);
    const dropped = withoutSettingValue(written, 'a');
    expect(dropped.settings).toEqual({ b: 2 });
    expect(base.settings).toEqual({ a: 1, b: 2 });
  });
});
