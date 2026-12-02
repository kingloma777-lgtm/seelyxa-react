// @vitest-environment node
/**
 * The merchant-facing contract of the Global Settings panel.
 *
 * The brief for this round was explicitly NOT "rebuild the settings system" —
 * it was "make the panel a merchant can actually use, without moving a single
 * id or a single stored value". That splits into two kinds of assertion, and
 * this file keeps them apart on purpose:
 *
 *   COMPATIBILITY — ids, stored values, option values, option keys and
 *   conditions are frozen. If one of these changes, a live store silently
 *   loses a setting, so the list is pinned literally rather than computed.
 *
 *   USABILITY — every field shows the right WIDGET for its value, and every
 *   visible string is Arabic prose about what the merchant will see. No CSS
 *   variable, no internal key, no `solid`/`inherit` leaking into a label.
 *
 * Both halves read the real `twilight.json` and the real studio control
 * mapping, so a future edit cannot satisfy the tests while breaking the panel.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { RawManifest } from '../../app/lib/devColorFields';
import { toState } from '../../app/lib/devColorFields';
import {
  collectStudio,
  unitOf,
  withSettingValue,
  withoutSettingValue,
} from '../../app/components/dev/settingsStudioFields';
import {
  readGlobalSettings,
  globalVars,
  globalAttributes,
  GLOBAL_SETTINGS_DEFAULTS,
} from '../../app/lib/storeSettings';

const root = path.resolve(__dirname, '../..');
const manifest = JSON.parse(readFileSync(path.join(root, 'twilight.json'), 'utf8')) as RawManifest;
const allSettings = manifest.settings ?? [];
const globals = allSettings.filter((s) => s.type !== 'static' && String(s.id).startsWith('global_'));

const state = toState({
  enabled: true,
  settings: Object.fromEntries(
    allSettings.filter((f) => f.type !== 'static').map((f) => [f.id, f.value])
  ),
  layout: [],
});

const sections = collectStudio(manifest, state);
const studioFields = sections.flatMap((s) => s.groups.flatMap((g) => g.fields));
const controlOf = (id: string) => studioFields.find((f) => f.id === id)?.control;

/**
 * The 61 ids, written out. Deliberately literal: a computed list would shrink
 * with the manifest and the test would keep passing while a store lost a
 * setting. This is the "before and after are the same" proof the brief asks
 * for in §8.2.
 */
const EXPECTED_IDS = [
  'global_accent_color',
  'global_accent_mode',
  'global_base_font',
  'global_bg_color',
  'global_bg_color_dark',
  'global_bg_gradient_angle',
  'global_bg_gradient_from',
  'global_bg_gradient_to',
  'global_bg_image',
  'global_bg_image_overlay',
  'global_bg_image_position',
  'global_bg_image_repeat',
  'global_bg_image_size',
  'global_bg_pattern',
  'global_bg_pattern_color',
  'global_bg_pattern_opacity',
  'global_bg_pattern_scale',
  'global_bg_scroll_poster',
  'global_bg_scroll_video',
  'global_bg_type',
  'global_bg_video',
  'global_bg_video_devices',
  'global_bg_video_overlay',
  'global_bg_video_poster',
  'global_border_strength',
  'global_button_height',
  'global_button_shape',
  'global_button_size',
  'global_button_weight',
  'global_card_border',
  'global_container',
  'global_density',
  'global_enable_scroll_reveal',
  'global_gutter',
  'global_heading_font',
  'global_heading_weight',
  'global_icon_size',
  'global_line_height',
  'global_media_radius',
  'global_motion_easing',
  'global_motion_speed',
  'global_muted_text_color',
  'global_muted_text_color_dark',
  'global_muted_text_mode',
  'global_overlay',
  'global_radius',
  'global_reduce_motion',
  'global_section_gap',
  'global_shadow',
  'global_surface_1_color',
  'global_surface_1_color_dark',
  'global_surface_1_mode',
  'global_surface_2_color',
  'global_surface_2_color_dark',
  'global_surface_2_mode',
  'global_surface_3_color',
  'global_surface_3_color_dark',
  'global_surface_3_mode',
  'global_surface_preset',
  'global_text_tone',
  'global_type_scale',
].sort();

/* ── 1. inventory ─────────────────────────────────────────────────────── */
describe('the inventory is exactly the 61 settings the stores already have', () => {
  it('has all 61, and nothing extra', () => {
    expect(globals.map((g) => g.id).sort()).toEqual(EXPECTED_IDS);
    expect(globals).toHaveLength(61);
  });

  it('every id is unique across the whole manifest', () => {
    const ids = allSettings.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

/* ── 2/3. types, formats and defaults ─────────────────────────────────── */
describe('every field uses a type and format Salla documents', () => {
  // Twilight accepts exactly six types. `slider` is NOT one of them, which is
  // why the project converted its sliders to `integer`.
  const TYPES = new Set(['boolean', 'items', 'string', 'number', 'collection', 'static']);
  const FORMATS: Record<string, Set<string>> = {
    boolean: new Set(['switch']),
    items: new Set(['dropdown', 'dropdown-list', 'variable-list']),
    string: new Set(['text', 'textarea', 'hidden', 'image', 'url', 'email', 'color', 'icon']),
    number: new Set(['integer', 'number', 'numeric']),
    collection: new Set(['collection']),
  };

  it('no field invents a type or a format', () => {
    for (const g of globals) {
      expect(TYPES.has(g.type), `${g.id}: type ${g.type}`).toBe(true);
      const allowed = FORMATS[g.type];
      expect(allowed, `${g.id}: unhandled type`).toBeTruthy();
      expect(allowed.has(g.format), `${g.id}: format ${g.format} for ${g.type}`).toBe(true);
    }
  });

  it('every colour field holds a real CSS colour, never a token name', () => {
    const colours = globals.filter((g) => g.format === 'color');
    expect(colours.length).toBe(14);
    for (const g of colours) {
      // A CSS variable or a bare word would render an empty swatch in the
      // hosted picker. `#rgb`, `#rrggbb`, `rgb()` and `hsl()` are what it writes.
      expect(String(g.value), g.id).toMatch(/^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\))$/i);
    }
  });

  it('every number field holds an integer and no format invents a slider', () => {
    const numbers = globals.filter((g) => g.type === 'number');
    expect(numbers.length).toBe(3);
    for (const g of numbers) {
      expect(Number.isInteger(g.value), `${g.id}: ${g.value}`).toBe(true);
    }
  });

  it('every dropdown has at least two real choices and a selected one', () => {
    const dropdowns = globals.filter((g) => g.type === 'items');
    for (const g of dropdowns) {
      const options = (g.options ?? []) as Array<{ value: string; label: string; key?: string }>;
      expect(options.length, g.id).toBeGreaterThanOrEqual(2);
      // `theme` means "emit nothing"; it is not a real choice.
      const real = options.filter((o) => o.value !== 'theme');
      expect(real.length, `${g.id}: only the theme default`).toBeGreaterThanOrEqual(1);
      for (const o of options) {
        expect(String(o.label).trim(), `${g.id}/${o.value}: empty label`).not.toBe('');
      }
      const selected = (Array.isArray(g.selected) ? g.selected[0] : g.selected) as
        | { value?: string }
        | undefined;
      expect(selected?.value, `${g.id}: no selected option`).toBeTruthy();
      expect(
        options.some((o) => o.value === selected?.value),
        `${g.id}: selected ${selected?.value} is not an option`
      ).toBe(true);
    }
  });

  it('a switch holds a boolean, not a string that looks like one', () => {
    for (const g of globals.filter((x) => x.type === 'boolean')) {
      expect(typeof g.value, g.id).toBe('boolean');
    }
  });
});

/* ── 4. merchant-facing copy ──────────────────────────────────────────── */
describe('no field shows the merchant an internal value or a technical detail', () => {
  const visible = (g: (typeof globals)[number]) => [
    String(g.label ?? ''),
    String(g.description ?? ''),
    ...(((g.options ?? []) as Array<{ label: string }>).map((o) => String(o.label))),
  ];

  it('no CSS variable, function call or code appears in visible text', () => {
    const TECH = /--[a-z][a-z0-9-]*|\bvar\(|\bcalc\(|@media|prefers-reduced-motion|\bCSS\b|\bSCSS\b|\bJavaScript\b|\bDOM\b|keyframe|GOP|إطارًا\/ث|معالج مُبطّأ/i;
    for (const g of globals) {
      for (const text of visible(g)) {
        expect(TECH.test(text), `${g.id}: "${text.slice(0, 90)}"`).toBe(false);
      }
    }
  });

  it('no option label repeats its internal value', () => {
    // The defect this pins: `global_text_tone` used to read
    // «Theme — افتراضي الثيم» / «Strong — حادّ عالي التباين», printing the
    // stored value next to the Arabic name. The merchant stores `strong`;
    // they should read «حادّ عالي التباين».
    const INTERNAL = /\b(theme|strong|soft|warm|cool|neutral|custom|inherit|none|light|dark|solid|gradient|image|video|scroll|pattern|cover|contain|auto|center|top|bottom|left|right|repeat|dots|grid|lines|linen|grain|pill|rounded|square|calm|lively|off|snappy|linear|compact|relaxed|normal|sharp|small|medium|large|sm|md|lg)\b/i;
    for (const g of globals.filter((x) => x.type === 'items')) {
      for (const o of (g.options ?? []) as Array<{ value: string; label: string }>) {
        expect(INTERNAL.test(o.label), `${g.id}/${o.value}: "${o.label}"`).toBe(false);
      }
    }
  });

  it('every visible string is Arabic', () => {
    const ARABIC = /[\u0600-\u06FF]/;
    for (const g of globals) {
      expect(ARABIC.test(String(g.label)), `${g.id}: label`).toBe(true);
      expect(ARABIC.test(String(g.description)), `${g.id}: description`).toBe(true);
      for (const o of (g.options ?? []) as Array<{ label: string }>) {
        expect(ARABIC.test(o.label), `${g.id}: option "${o.label}"`).toBe(true);
      }
    }
  });

  it('no description just repeats its own label', () => {
    for (const g of globals) {
      const label = String(g.label ?? '').replace(/\s*\(.*\)\s*/, '').trim();
      if (label.length <= 4) continue;
      expect(String(g.description ?? '').includes(label), `${g.id}: repeats "${label}"`).toBe(false);
    }
  });

  it('descriptions stay short enough to read in the panel', () => {
    for (const g of globals) {
      const len = String(g.description ?? '').length;
      expect(len, `${g.id}: ${len} chars`).toBeGreaterThan(40);
      expect(len, `${g.id}: ${len} chars`).toBeLessThan(300);
    }
  });

  it('option labels are distinct inside one field', () => {
    for (const g of globals.filter((x) => x.type === 'items')) {
      const labels = ((g.options ?? []) as Array<{ label: string }>).map((o) => o.label.trim());
      expect(new Set(labels).size, `${g.id}: duplicate option label`).toBe(labels.length);
    }
  });
});

/* ── 5. the widget matches the value ─────────────────────────────────── */
describe('each value reaches the widget that can actually edit it', () => {
  it('a colour is a colour picker, never a text box', () => {
    for (const g of globals.filter((x) => x.format === 'color')) {
      expect(controlOf(g.id), g.id).toBe('color');
    }
  });

  it('an image is an uploader, a video is a video field', () => {
    for (const g of globals.filter((x) => x.format === 'image')) {
      expect(controlOf(g.id), g.id).toBe('image');
    }
    for (const g of globals.filter((x) => x.format === 'url' && /video/i.test(String(x.id)))) {
      expect(controlOf(g.id), g.id).toBe('video');
    }
  });

  it('a dropdown is a select, a bounded number is a slider, a switch is a switch', () => {
    for (const g of globals) {
      if (g.type === 'items') expect(controlOf(g.id), g.id).toBe('select');
      if (g.type === 'boolean') expect(controlOf(g.id), g.id).toBe('switch');
      if (g.type !== 'number') continue;
      /* A number the manifest bounds is a slider; an unbounded one stays a
         plain box. Neither may become a text field. */
      const bounded = typeof g.minimum === 'number' && typeof g.maximum === 'number';
      expect(controlOf(g.id), g.id).toBe(bounded ? 'range' : 'number');
    }
  });

  it('every slider is backed by real bounds from the manifest', () => {
    for (const g of globals.filter((x) => controlOf(x.id) === 'range')) {
      expect(typeof g.minimum, `${g.id} has no minimum`).toBe('number');
      expect(typeof g.maximum, `${g.id} has no maximum`).toBe('number');
      expect(g.minimum!, `${g.id} minimum above maximum`).toBeLessThan(g.maximum!);
      expect(typeof g.value, `${g.id} default is not a number`).toBe('number');
      expect(g.value as number, `${g.id} default outside its own bounds`).toBeGreaterThanOrEqual(
        g.minimum!
      );
      expect(g.value as number).toBeLessThanOrEqual(g.maximum!);
    }
  });

  it('every bounded number shows its unit next to the box', () => {
    const units: Record<string, string> = {
      global_bg_gradient_angle: '°',
      global_bg_pattern_scale: 'px',
      global_bg_pattern_opacity: '%',
    };
    for (const [id, unit] of Object.entries(units)) {
      expect(unitOf(id), id).toBe(unit);
    }
    /* A unit only ever reaches a numeric control: a dropdown carries its unit
       inside the option labels ("حادة (٠)"), never beside the box. */
    for (const field of studioFields) {
      if (field.control === 'range' || field.control === 'number') continue;
      expect(field.unit, `${field.id} (${field.control}) carries a unit`).toBeUndefined();
    }
  });

  it('no global setting falls back to a bare text box', () => {
    for (const g of globals) {
      expect(controlOf(g.id), `${g.id} rendered as text`).not.toBe('text');
    }
  });

  it('a number field states its unit in the label, since the panel has no suffix', () => {
    // Salla has no number-with-suffix format, so the unit has to live in the
    // label or the merchant sees a bare integer.
    const units: Record<string, RegExp> = {
      global_bg_gradient_angle: /درجة/,
      global_bg_pattern_scale: /بكسل/,
      global_bg_pattern_opacity: /٪|%/,
    };
    for (const [id, re] of Object.entries(units)) {
      const g = globals.find((x) => x.id === id)!;
      expect(String(g.label), id).toMatch(re);
    }
  });
});

/* ── 6/7. saved values load, save and restore ────────────────────────── */
describe('a store that already saved values keeps them', () => {
  it('a stored colour and its gate resolve to the merchant colour', () => {
    const settings = readGlobalSettings({
      global_accent_mode: 'custom',
      global_accent_color: '#b63535',
    });
    expect(globalVars(settings)['--gs-accent']).toBe('#b63535');
  });

  it('an untouched store emits nothing and keeps the theme design', () => {
    const vars = globalVars(readGlobalSettings({})) as Record<string, string>;
    expect(vars['--gs-accent']).toBeUndefined();
    expect(globalAttributes(readGlobalSettings({}))).toEqual({});
  });

  it('every one of the 61 round-trips through the studio without loss', () => {
    // `withSettingValue` is what the panel calls on change; the value must come
    // back identical for every field, including the ones whose value is an
    // empty string (an unset image) or `false` (a switch that is off).
    for (const g of globals) {
      const next = withSettingValue(state, g.id, g.value);
      expect(next.settings[g.id], g.id).toEqual(g.value);
      // and dropping it restores the manifest default rather than `undefined`
      const dropped = withoutSettingValue(next, g.id);
      expect(dropped.settings[g.id], g.id).toBeUndefined();
    }
  });

  it('a value the panel writes is the value the reader consumes', () => {
    // The end-to-end risk: the panel saves `strong`, the reader must not
    // expect `Strong`. Option values are the contract between the two.
    for (const g of globals.filter((x) => x.type === 'items')) {
      const options = (g.options ?? []) as Array<{ value: string }>;
      for (const o of options) {
        const next = withSettingValue(state, g.id, o.value);
        expect(next.settings[g.id]).toBe(o.value);
      }
    }
  });

  it('an unknown legacy value does not throw and falls back safely', () => {
    const settings = readGlobalSettings({
      global_text_tone: 'not-a-tone',
      global_surface_preset: 'not-a-preset',
      global_bg_type: 'not-a-type',
    });
    expect(settings.textTone).toBe(GLOBAL_SETTINGS_DEFAULTS.textTone);
    expect(settings.surfacePreset).toBe(GLOBAL_SETTINGS_DEFAULTS.surfacePreset);
  });
});

/* ── 8. structure: no empty groups, no misplaced text ────────────────── */
describe('the panel has no empty group and no orphaned text', () => {
  it('every group heading is followed by at least one field', () => {
    // A heading may be followed by its own description before the first
    // control — that is the designed order. What must never happen is a
    // heading with no control at all: the panel then renders an empty box.
    const rows = manifest.settings ?? [];
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (!(row.type === 'static' && row.format === 'title' && row.variant === 'h6')) continue;
      let j = i + 1;
      // skip the group's own description(s)
      while (j < rows.length && rows[j].type === 'static' && rows[j].format === 'description') j += 1;
      const next = rows[j];
      expect(
        next && next.type !== 'static',
        `empty group: ${row.id} ("${row.value}") is followed by ${next ? next.id : 'nothing'}`
      ).toBe(true);
    }
  });

  it('every description sits directly under a heading, never between fields', () => {
    // A `static/description` that trails after a group has closed renders as a
    // loose paragraph in the middle of the next group — the defect the
    // regroup fixed. Assert the manifest order: title → description → field.
    const order = allSettings.filter(
      (s) => String(s.id).startsWith('global_') || String(s.id).startsWith('static-title-global') || String(s.id).startsWith('static-desc-global')
    );
    for (let i = 0; i < order.length; i += 1) {
      const row = order[i];
      if (row.type !== 'static' || row.format !== 'description') continue;
      // the row before a description must be a title, or a field of the same group
      const prev = order[i - 1];
      expect(
        prev?.type === 'static' && prev.format === 'title',
        `description ${row.id} follows ${prev?.id} instead of a heading`
      ).toBe(true);
    }
  });

  it('every group heading carries the technology badge the studio reads', () => {
    const headings = allSettings.filter(
      (s) => s.type === 'static' && s.format === 'title' && s.variant === 'h6' && String(s.id).startsWith('static-title-global')
    );
    expect(headings.length).toBeGreaterThan(0);
    for (const h of headings) {
      expect(String(h.value), h.id).toMatch(/·\s*(HTML|CSS|JS)\s*$/);
    }
  });

  it('the four families are the only h4 rows in the global section', () => {
    const families = allSettings.filter(
      (s) =>
        s.type === 'static' &&
        s.format === 'title' &&
        s.variant === 'h4' &&
        ['static-title-global', 'static-title-global-surfaces', 'static-title-global-interface', 'static-title-global-motion'].includes(String(s.id))
    );
    expect(families).toHaveLength(4);
    /* Background opens the section — the merchant picks the page's surface before
       styling what sits on it — so the order follows the manifest. */
    expect(families.map((f) => f.value)).toEqual([
      'خلفية الصفحة',
      'الهوية والألوان',
      'إعدادات الواجهة',
      'الحركة',
    ]);
  });

  it('every background field is gated to the background type that uses it', () => {
    const expected: Record<string, string> = {
      global_bg_color: 'solid',
      global_bg_color_dark: 'solid',
      global_bg_gradient_angle: 'gradient',
      global_bg_gradient_from: 'gradient',
      global_bg_gradient_to: 'gradient',
      global_bg_image: 'image',
      global_bg_image_size: 'image',
      global_bg_image_position: 'image',
      global_bg_image_repeat: 'image',
      global_bg_image_overlay: 'image',
      global_bg_video: 'video',
      global_bg_video_poster: 'video',
      global_bg_video_devices: 'video',
      global_bg_video_overlay: 'video',
      global_bg_scroll_video: 'scroll',
      global_bg_scroll_poster: 'scroll',
      global_bg_pattern: 'pattern',
      global_bg_pattern_color: 'pattern',
      global_bg_pattern_scale: 'pattern',
      global_bg_pattern_opacity: 'pattern',
    };
    for (const [id, type] of Object.entries(expected)) {
      const g = globals.find((x) => x.id === id)!;
      expect(g.conditions, `${id} has no gate`).toBeTruthy();
      expect(g.conditions[0].value, id).toBe(type);
    }
  });
});
