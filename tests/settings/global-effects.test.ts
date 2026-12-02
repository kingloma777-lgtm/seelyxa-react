// @vitest-environment node
/**
 * Every control in the store-settings panel, proven to do something.
 *
 * `no-dead-settings.test.ts` proves each `global_*` field is READ. That is
 * necessary and not sufficient: a field can be read, resolved, and then land on
 * a variable nothing consumes — the "inert panel" this system exists to
 * prevent. This file drives the real resolver with the real manifest options
 * and asserts the output CHANGES.
 *
 * Three failure modes it catches, none of which a type error or a screenshot
 * would show:
 *
 *  1. **An option the resolver does not accept.** The manifest offers
 *     `motion_speed: normal`; `MOTION_SPEEDS` has no `normal`, so the merchant
 *     picks "normal" and silently gets `theme`. The option is dead on arrival.
 *  2. **A setting that resolves but emits nothing** — a control wired to
 *     nothing.
 *  3. **A resolver field with no manifest field**, or the reverse: the panel
 *     and the code drifting apart one key at a time.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import {
  GLOBAL_ATTR_NAMES,
  GLOBAL_SETTINGS_DEFAULTS,
  GLOBAL_VAR_NAMES,
  globalAttributes,
  globalVars,
  readGlobalSettings,
} from '../../app/lib/storeSettings';

const themeRoot = fileURLToPath(new URL('../../', import.meta.url));
const manifest = JSON.parse(fs.readFileSync(path.join(themeRoot, 'twilight.json'), 'utf8'));

/**
 * The manifest id ↔ the resolver PATH, written out rather than derived.
 * `global_accent_color` becomes `accent` and `global_enable_scroll_reveal`
 * becomes `scrollReveal`, so a snake→camel rule would quietly pass for the 25
 * fields that happen to match and hide the two that do not.
 *
 * A dot path, not a key, because the system is no longer one flat object: the
 * page background is a group with one sub-object per type, and each surface is
 * a group of three faces. The path is what makes the bijection below still
 * exact — one manifest field, one leaf.
 */
const FIELD: Record<string, string> = {
  global_accent_mode: 'accentMode',
  global_accent_color: 'accent',
  global_surface_preset: 'surfacePreset',
  global_text_tone: 'textTone',
  global_border_strength: 'borderStrength',
  global_type_scale: 'typeScale',
  global_line_height: 'lineHeight',
  global_base_font: 'baseFont',
  global_heading_font: 'headingFont',
  global_heading_weight: 'headingWeight',
  global_container: 'container',
  global_gutter: 'gutter',
  global_section_gap: 'sectionGap',
  global_density: 'density',
  global_radius: 'radius',
  global_media_radius: 'mediaRadius',
  global_shadow: 'shadow',
  global_card_border: 'cardBorder',
  global_button_shape: 'buttonShape',
  global_button_height: 'buttonHeight',
  global_button_size: 'buttonSize',
  global_button_weight: 'buttonWeight',
  global_icon_size: 'iconSize',
  global_motion_speed: 'motionSpeed',
  global_motion_easing: 'motionEasing',
  global_reduce_motion: 'reduceMotion',
  global_enable_scroll_reveal: 'scrollReveal',
  global_overlay: 'overlay',

  /* the page background */
  global_bg_type: 'background.type',
  global_bg_color: 'background.solid.day',
  global_bg_color_dark: 'background.solid.night',
  global_bg_gradient_angle: 'background.gradient.angle',
  global_bg_gradient_from: 'background.gradient.from',
  global_bg_gradient_to: 'background.gradient.to',
  global_bg_image: 'background.image.src',
  global_bg_image_size: 'background.image.size',
  global_bg_image_position: 'background.image.position',
  global_bg_image_repeat: 'background.image.repeat',
  global_bg_image_overlay: 'background.image.overlay',
  global_bg_video: 'background.video.src',
  global_bg_video_poster: 'background.video.poster',
  global_bg_video_devices: 'background.video.devices',
  global_bg_video_overlay: 'background.video.overlay',
  global_bg_scroll_video: 'background.scroll.src',
  global_bg_scroll_poster: 'background.scroll.poster',
  global_bg_pattern: 'background.pattern.kind',
  global_bg_pattern_color: 'background.pattern.color',
  global_bg_pattern_scale: 'background.pattern.scale',
  global_bg_pattern_opacity: 'background.pattern.opacity',

  /* the three surfaces and the muted ink */
  global_surface_1_mode: 'surfaces.s1.mode',
  global_surface_1_color: 'surfaces.s1.day',
  global_surface_1_color_dark: 'surfaces.s1.night',
  global_surface_2_mode: 'surfaces.s2.mode',
  global_surface_2_color: 'surfaces.s2.day',
  global_surface_2_color_dark: 'surfaces.s2.night',
  global_surface_3_mode: 'surfaces.s3.mode',
  global_surface_3_color: 'surfaces.s3.day',
  global_surface_3_color_dark: 'surfaces.s3.night',
  global_muted_text_mode: 'muted.mode',
  global_muted_text_color: 'muted.day',
  global_muted_text_color_dark: 'muted.night',
};

/** Read a dot path out of the resolved settings. */
function readPath(source: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((node, step) => {
    if (node === null || typeof node !== 'object') return undefined;
    return (node as Record<string, unknown>)[step];
  }, source);
}

/** Every leaf in the resolved object, as a dot path. */
function leafPaths(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    leafPaths(child, prefix ? `${prefix}.${key}` : key)
  );
}

/** What a setting produces: the custom properties, the attributes, or both. */
function output(settings: Record<string, unknown>): string {
  const resolved = readGlobalSettings(settings);
  return JSON.stringify([globalVars(resolved), globalAttributes(resolved)]);
}

const fields = (manifest.settings ?? []).filter(
  (s: { id?: string; type: string }) => s.type !== 'static' && String(s.id).startsWith('global_')
);

const EMPTY = output({});

/**
 * The panel must not ask a question the current answer has made irrelevant.
 *
 * The background type is a switch, and each type owns its own fields: an image
 * needs size/position/repeat, a video needs devices/overlay, a pattern needs a
 * kind. Showing all of them at once is how a merchant ends up setting a video
 * overlay for a solid colour and concluding the panel is broken.
 *
 * The strong assertion is the last one: EVERY `global_bg_*` field except the
 * type selector must carry a condition. A field added later without one fails
 * here instead of shipping visible for all six types — which is exactly the
 * defect this test was written after finding.
 */
describe('the background type gates its own fields', () => {
  const bgFields = fields.filter(
    (s: { id: string }) => s.id.startsWith('global_bg_') && s.id !== 'global_bg_type'
  );

  it('every type-specific field is conditional', () => {
    for (const field of bgFields) {
      const conditions = (field as { conditions?: unknown[] }).conditions ?? [];
      expect(conditions.length, `${field.id} is visible for every type`).toBeGreaterThan(0);
    }
  });

  it('each field is gated on the type it actually serves', () => {
    const gatedOn = (type: string) =>
      bgFields
        .filter((f: { conditions?: Array<{ id: string; value: string }> }) =>
          (f.conditions ?? []).some((c) => c.id === 'global_bg_type' && c.value === type)
        )
        .map((f: { id: string }) => f.id);

    expect(gatedOn('image').sort()).toEqual([
      'global_bg_image',
      'global_bg_image_overlay',
      'global_bg_image_position',
      'global_bg_image_repeat',
      'global_bg_image_size',
    ]);
    expect(gatedOn('video').sort()).toEqual([
      'global_bg_video',
      'global_bg_video_devices',
      'global_bg_video_overlay',
      'global_bg_video_poster',
    ]);
    expect(gatedOn('scroll').sort()).toEqual(['global_bg_scroll_poster', 'global_bg_scroll_video']);
    expect(gatedOn('pattern').sort()).toEqual([
      'global_bg_pattern',
      'global_bg_pattern_color',
      'global_bg_pattern_opacity',
      'global_bg_pattern_scale',
    ]);
    expect(gatedOn('gradient').sort()).toEqual([
      'global_bg_gradient_angle',
      'global_bg_gradient_from',
      'global_bg_gradient_to',
    ]);
    expect(gatedOn('solid').sort()).toEqual(['global_bg_color', 'global_bg_color_dark']);
  });
});

describe('the panel and the resolver describe the same surface', () => {
  it('every manifest field has a resolver field, and every resolver field a manifest field', () => {
    const manifestIds = fields.map((s: { id: string }) => s.id).sort();
    expect(manifestIds).toEqual(Object.keys(FIELD).sort());
    expect(leafPaths(GLOBAL_SETTINGS_DEFAULTS).sort()).toEqual(Object.values(FIELD).sort());
  });
});

describe('global_text_tone is a preset selector, not a colour field', () => {
  const field = fields.find((s: { id: string }) => s.id === 'global_text_tone');

  it('uses the only control Twilight supports for four named choices', () => {
    expect(field).toBeDefined();
    expect(field!.type).toBe('items');
    expect(field!.format).toBe('dropdown-list');
    expect(field!.format).not.toBe('color');
    expect(field!.type).not.toBe('string');
    expect(field!.source).toBeUndefined();
  });

  it('offers exactly theme / strong / soft / warm, defaulting to theme', () => {
    const options = field!.options as Array<{ label: string; value: string }>;
    // The STORED values are the contract with the resolver — they must not move.
    expect(options.map((o) => o.value)).toEqual(['theme', 'strong', 'soft', 'warm']);
    /* The visible labels used to read «Theme — افتراضي الثيم», printing the
       internal value beside the Arabic name. They are Arabic-only now, which is
       what every other dropdown in the panel already did. */
    for (const option of options) {
      expect(option.label, option.value).toMatch(/[\u0600-\u06FF]/);
      expect(option.label, option.value).not.toMatch(/\b(Theme|Strong|Soft|Warm)\b/);
      expect(option.label, option.value).not.toContain('—');
    }
    const selected = Array.isArray(field!.selected) ? field!.selected[0] : field!.selected;
    expect(selected?.value).toBe('theme');
  });

  it('explains the night faces instead of claiming the setting is day-only', () => {
    expect(field!.description).toMatch(/شكل ليلي|وجه ليلي/);
    expect(field!.description).not.toContain('لا تُطبَّق في الوضع الليلي');
  });
});

describe('every option in the panel is a value the resolver accepts', () => {
  const items = fields.filter((s: { type: string }) => s.type === 'items');

  it('covers every dropdown in the group', () => {
    expect(items.length).toBeGreaterThanOrEqual(18);
  });

  for (const setting of items) {
    it(`${setting.id} — no option falls back to "theme"`, () => {
      const rejected: string[] = [];

      for (const option of setting.options as Array<{ value: string }>) {
        const resolved = readPath(
          readGlobalSettings({ [setting.id]: option.value }),
          FIELD[setting.id]
        );
        // `theme` is only correct when the option IS `theme`
        if (resolved !== option.value) {
          rejected.push(`${option.value} → ${String(resolved)}`);
        }
      }

      expect(rejected, `${setting.id} has options the resolver does not accept`).toEqual([]);
    });
  }
});

/**
 * The accent is a PAIR: `mode = custom` alone decides nothing (there is no
 * colour yet) and a colour alone is ignored (the mode is still `salla`). Half
 * a decision is not a decision, so the two fields are proven together below
 * instead of one at a time.
 */
const PAIRED = new Set(['global_accent_mode', 'global_accent_color']);

/**
 * Free-text fields whose shipped default is EMPTY (an image or a video the
 * merchant has not uploaded yet). Their "option" is the empty default, which
 * correctly emits nothing, so the probe supplies a real value instead of
 * pretending the control is dead.
 */
const PROBE: Record<string, Array<string | boolean>> = {
  global_bg_image: ['https://cdn.example.com/a.jpg'],
  global_bg_video: ['https://cdn.example.com/a.mp4'],
  global_bg_scroll_video: ['https://cdn.example.com/s.mp4'],
};

/**
 * Fields that only mean something once another field is set.
 *
 * A background's colour is not a decision until the type is "solid"; an
 * element's colour is not a decision until its mode is "custom". Proving those
 * one at a time would report every one of them as a dead control, which is the
 * opposite of the truth — they are conditional by design, and the panel hides
 * them until the condition holds. The prerequisite is written here so the test
 * drives the same pair the merchant does.
 */
const PREREQ: Record<string, Record<string, unknown>> = {
  global_bg_color: { global_bg_type: 'solid' },
  global_bg_color_dark: { global_bg_type: 'solid' },
  global_bg_gradient_angle: { global_bg_type: 'gradient' },
  global_bg_gradient_from: { global_bg_type: 'gradient' },
  global_bg_gradient_to: { global_bg_type: 'gradient' },
  global_bg_image: { global_bg_type: 'image' },
  global_bg_image_size: { global_bg_type: 'image', global_bg_image: 'https://cdn.example.com/a.jpg' },
  global_bg_image_position: { global_bg_type: 'image', global_bg_image: 'https://cdn.example.com/a.jpg' },
  global_bg_image_repeat: { global_bg_type: 'image', global_bg_image: 'https://cdn.example.com/a.jpg' },
  global_bg_image_overlay: { global_bg_type: 'image', global_bg_image: 'https://cdn.example.com/a.jpg' },
  global_bg_video: { global_bg_type: 'video' },
  global_bg_video_poster: { global_bg_type: 'video', global_bg_video: 'https://cdn.example.com/a.mp4' },
  global_bg_video_devices: { global_bg_type: 'video', global_bg_video: 'https://cdn.example.com/a.mp4' },
  global_bg_video_overlay: { global_bg_type: 'video', global_bg_video: 'https://cdn.example.com/a.mp4' },
  global_bg_scroll_video: { global_bg_type: 'scroll' },
  global_bg_scroll_poster: { global_bg_type: 'scroll', global_bg_scroll_video: 'https://cdn.example.com/s.mp4' },
  global_bg_pattern: { global_bg_type: 'pattern' },
  global_bg_pattern_color: { global_bg_type: 'pattern' },
  global_bg_pattern_scale: { global_bg_type: 'pattern' },
  global_bg_pattern_opacity: { global_bg_type: 'pattern' },
  global_surface_1_color: { global_surface_1_mode: 'custom' },
  global_surface_1_color_dark: { global_surface_1_mode: 'custom' },
  global_surface_2_color: { global_surface_2_mode: 'custom' },
  global_surface_2_color_dark: { global_surface_2_mode: 'custom' },
  global_surface_3_color: { global_surface_3_mode: 'custom' },
  global_surface_3_color_dark: { global_surface_3_mode: 'custom' },
  global_muted_text_color: { global_muted_text_mode: 'custom' },
  global_muted_text_color_dark: { global_muted_text_mode: 'custom' },
};

describe('every setting actually changes the document', () => {
  for (const setting of fields) {
    const id = setting.id as string;
    const field = FIELD[id];
    if (PAIRED.has(id)) continue;

    it(`${id} — at least one option emits something`, () => {
      /* `scrollReveal` is a behaviour, not a token: it arms the observer in
         `ThemeLayout`, so its proof is a different one (below). */
      if (field === 'scrollReveal') {
        const layout = fs.readFileSync(
          path.join(themeRoot, 'app/components/layout/ThemeLayout.tsx'),
          'utf8'
        );
        expect(layout).toContain('globalSettings.scrollReveal');
        /* Whitespace-insensitive: the call is multi-line now that it passes
           both permissions, and pinning the exact source text only made this
           test fail on reformatting rather than on behaviour. */
        expect(layout.replace(/\s+/g, ' ')).toContain('initScrollReveal(main, { enabled: revealEnabled');
        // the merchant's reduced-motion switch must reach the same call, or the
        // reveal layer could hide content that the switch said to leave alone.
        expect(layout.replace(/\s+/g, ' ')).toContain('reduceMotion:');
        return;
      }

      const values: Array<string | boolean> =
        PROBE[id] ??
        (setting.type === 'items'
          ? (setting.options as Array<{ value: string }>).map((o) => o.value)
          : setting.type === 'boolean'
            ? [true, false]
            : [setting.value]);

      const changed = values.filter(
        (value) => output({ ...(PREREQ[id] ?? {}), [id]: value }) !== EMPTY
      );

      expect(changed.length, `${id} emits nothing for any option`).toBeGreaterThan(0);
    });
  }

  it('the accent pair emits only when both halves are chosen', () => {
    expect(output({ global_accent_mode: 'custom' })).toBe(EMPTY);
    expect(output({ global_accent_color: '#7c3aed' })).toBe(EMPTY);
    expect(
      globalVars(readGlobalSettings({ global_accent_mode: 'custom', global_accent_color: '#7c3aed' }))
    ).toEqual({ '--gs-accent': '#7c3aed' });
    // and the salla mode wins over a leftover colour, so the engine value stands
    expect(
      globalVars(readGlobalSettings({ global_accent_mode: 'salla', global_accent_color: '#7c3aed' }))
    ).toEqual({});
  });

  it('a switch is not "on" by default and inert when flipped', () => {
    // `global_card_border` defaults to true; turning it OFF must emit an attribute
    expect(globalAttributes(readGlobalSettings({ global_card_border: false }))).toEqual({
      'data-gs-card-border': 'off',
    });
    expect(globalAttributes(readGlobalSettings({ global_card_border: true }))).toEqual({});

    expect(globalAttributes(readGlobalSettings({ global_reduce_motion: true }))).toEqual({
      'data-reduce-motion': '1',
    });
    expect(globalAttributes(readGlobalSettings({ global_reduce_motion: false }))).toEqual({});
  });
});

describe('the untouched panel emits nothing at all', () => {
  it('no custom property and no attribute', () => {
    expect(EMPTY).toBe('[{},{}]');
  });

  it('every option spelled `theme` resolves to the shipped design', () => {
    /* Only the dropdowns that actually OFFER `theme` — a background type list
       or an element mode has no such option, and forcing the string into them
       would fall back to the default and prove nothing. */
    const themed = fields
      .filter(
        (s: { type: string; options?: Array<{ value: string }> }) =>
          s.type === 'items' && (s.options ?? []).some((o) => o.value === 'theme')
      )
      .reduce<Record<string, string>>((acc, s: { id: string }) => {
        acc[s.id] = 'theme';
        return acc;
      }, {});

    expect(Object.keys(themed).length).toBeGreaterThanOrEqual(10);
    expect(output(themed)).toBe('[{},{}]');
  });

  it('every element left on `inherit` resolves to the shipped design', () => {
    const inherited: Record<string, unknown> = {};
    for (const [id, path] of Object.entries(FIELD)) {
      if (path.endsWith('.mode')) inherited[id] = 'inherit';
    }
    expect(Object.keys(inherited).length).toBe(4);
    expect(output(inherited)).toBe('[{},{}]');
  });
});

/**
 * The opt-in attributes are the only channel that needs a stylesheet rule, and
 * a rule keyed on an attribute nobody writes is invisible. Each one below is
 * matched against a selector in `01-settings/global-settings.scss`.
 */
describe('every attribute the resolver can emit has a rule that reads it', () => {
  const sheet = [
    fs.readFileSync(path.join(themeRoot, 'app/styles/01-settings/global-settings.scss'), 'utf8'),
    /* the background layer's rules live in their own sheet, imported right
       after the bridge — same contract, different file */
    fs.readFileSync(path.join(themeRoot, 'app/styles/01-settings/background.scss'), 'utf8'),
  ].join('\n');

  const cases: Array<[Record<string, unknown>, string]> = [
    [{ global_media_radius: 'medium' }, 'html[data-gs-media]'],
    [{ global_button_shape: 'pill' }, 'html[data-gs-btn]'],
    [{ global_icon_size: '20' }, 'html[data-gs-icon]'],
    [{ global_card_border: false }, "html[data-gs-card-border='off']"],
    [{ global_shadow: 'soft' }, 'html[data-gs-shadow]'],
    [{ global_reduce_motion: true }, "html[data-reduce-motion='1']"],
    [{ global_bg_type: 'gradient' }, 'html[data-bg-media]'],
  ];

  for (const [settings, selector] of cases) {
    it(`${selector} exists for ${JSON.stringify(settings)}`, () => {
      const attrs = globalAttributes(readGlobalSettings(settings));
      expect(Object.keys(attrs).length).toBe(1);
      expect(sheet).toContain(selector);
    });
  }
});

/**
 * The cleanup list, and the reason it has to be exhaustive.
 *
 * `applyGlobalSettings` clears a property by name, so a property the resolver
 * can emit but the list omits is a value that can never be taken back: the
 * merchant sets a radius, then sets it to "theme", and the inline declaration
 * survives — inline out-ranks every stylesheet rule, so the token never comes
 * back and the control looks stuck. The list is also read in the other
 * direction: a name that is never emitted would be cleared every time, which
 * is dead weight in a hot path.
 */
describe('the cleanup list is exactly the set of properties the resolver emits', () => {
  /** Every setting at a value that emits, so nothing is missing from the union. */
  const EVERYTHING: Record<string, unknown> = {
    global_accent_mode: 'custom',
    global_accent_color: '#7c3aed',
    global_surface_preset: 'warm',
    global_text_tone: 'soft',
    global_border_strength: 'strong',
    global_type_scale: '110',
    global_line_height: 'relaxed',
    global_base_font: 'display',
    global_heading_font: 'display',
    global_heading_weight: '800',
    global_container: '1440',
    global_gutter: '32',
    global_section_gap: '48',
    global_density: 'relaxed',
    global_radius: '12',
    global_media_radius: 'large',
    global_shadow: 'strong',
    global_card_border: false,
    global_button_shape: 'pill',
    global_button_height: '48',
    global_button_size: 'lg',
    global_button_weight: '600',
    global_icon_size: '20',
    global_motion_speed: 'calm',
    global_motion_easing: 'snappy',
    global_reduce_motion: true,
    global_overlay: 'dark',

    /* The background. One type can be active, so the fixture picks the one that
       emits the most: `pattern` writes the media pair, the size/position/repeat
       trio and both scrims. The other types' fields are present (the coverage
       assertion below requires every control) but conditional, which is what
       `PREREQ` is for. */
    global_bg_type: 'pattern',
    global_bg_color: '#f4efe6',
    global_bg_color_dark: '#17120d',
    global_bg_gradient_angle: 200,
    global_bg_gradient_from: '#faf7f2',
    global_bg_gradient_to: '#e6dccb',
    global_bg_image: 'https://cdn.example.com/bg.jpg',
    global_bg_image_size: 'contain',
    global_bg_image_position: 'top',
    global_bg_image_repeat: 'repeat-x',
    global_bg_image_overlay: 'strong',
    global_bg_video: 'https://cdn.example.com/bg.mp4',
    global_bg_video_poster: 'https://cdn.example.com/poster.jpg',
    global_bg_video_devices: 'desktop',
    global_bg_video_overlay: 'soft',
    global_bg_scroll_video: 'https://cdn.example.com/scroll.mp4',
    global_bg_scroll_poster: 'https://cdn.example.com/scroll.jpg',
    global_bg_pattern: 'grid',
    global_bg_pattern_color: '#2b2620',
    global_bg_pattern_scale: 28,
    global_bg_pattern_opacity: 12,

    global_surface_1_mode: 'custom',
    global_surface_1_color: '#fffdf8',
    global_surface_1_color_dark: '#1d1812',
    global_surface_2_mode: 'custom',
    global_surface_2_color: '#f4efe6',
    global_surface_2_color_dark: '#241e17',
    global_surface_3_mode: 'custom',
    global_surface_3_color: '#eae3d6',
    global_surface_3_color_dark: '#2e271e',
    global_muted_text_mode: 'custom',
    global_muted_text_color: '#736c63',
    global_muted_text_color_dark: '#a89e8e',
  };

  /* One background type can be active at a time, and the union needs TWO of
     them: `pattern` writes the layer variables (media pair, size/position/
     repeat, both scrims) and `solid` writes the shell's night face. Neither
     writes the other's — that is the separation, not an omission. */
  const SOLID: Record<string, unknown> = {
    global_bg_type: 'solid',
    global_bg_color: '#f4efe6',
    global_bg_color_dark: '#17120d',
  };

  it('the properties match the list, both directions', () => {
    const emitted = [
      ...new Set([
        ...Object.keys(globalVars(readGlobalSettings(EVERYTHING))),
        ...Object.keys(globalVars(readGlobalSettings(SOLID))),
      ]),
    ].sort();
    expect(emitted).toEqual([...GLOBAL_VAR_NAMES].sort());
  });

  it('the attributes match their list, both directions', () => {
    const emitted = Object.keys(globalAttributes(readGlobalSettings(EVERYTHING))).sort();
    expect(emitted).toEqual([...GLOBAL_ATTR_NAMES].sort());
  });

  it('the sample above really does exercise every control', () => {
    // a field left out of EVERYTHING would shrink the union silently and the
    // two assertions above would then compare two equally short lists.
    // `scrollReveal` is excluded on purpose: it emits nothing, because its
    // consumer is the observer `ThemeLayout` arms, not a custom property.
    const emitting = Object.keys(FIELD).filter((id) => id !== 'global_enable_scroll_reveal');
    expect(Object.keys(EVERYTHING).sort()).toEqual(emitting.sort());
  });

  it('no name in either list is duplicated', () => {
    expect(new Set(GLOBAL_VAR_NAMES).size).toBe(GLOBAL_VAR_NAMES.length);
    expect(new Set(GLOBAL_ATTR_NAMES).size).toBe(GLOBAL_ATTR_NAMES.length);
  });
});

/**
 * The three attributes added to close §8, each with the property that makes it
 * worth having rather than a plain token.
 *
 * `data-gs-shadow` and `data-gs-heading-weight` carry the VALUE, not a `1`:
 * the rules read `--shadow-card` / `--fw-heading`, and writing the level into
 * the attribute is what lets a test prove all four levels reach the DOM instead
 * of only the one that happened to be hardcoded in the selector.
 */
describe('the elevation, heading and container switches', () => {
  it('every shadow level emits its own attribute value', () => {
    for (const level of ['none', 'soft', 'medium', 'strong'] as const) {
      const attrs = globalAttributes(readGlobalSettings({ global_shadow: level }));
      expect(attrs['data-gs-shadow'], level).toBe(level);
    }
    // and `theme` stays silent, so an untouched store paints its own elevation
    expect(globalAttributes(readGlobalSettings({ global_shadow: 'theme' }))['data-gs-shadow']).toBeUndefined();
  });

  it('every heading weight emits its own attribute value', () => {
    for (const weight of ['600', '700', '800'] as const) {
      const attrs = globalAttributes(readGlobalSettings({ global_heading_weight: weight }));
      expect(attrs['data-gs-heading-weight'], weight).toBe(weight);
    }
    expect(
      globalAttributes(readGlobalSettings({ global_heading_weight: 'theme' }))['data-gs-heading-weight']
    ).toBeUndefined();
  });

  it('the container switch is a plain opt-in', () => {
    expect(globalAttributes(readGlobalSettings({ global_container: '1280' }))['data-gs-container']).toBe('1');
    expect(
      globalAttributes(readGlobalSettings({ global_container: 'theme' }))['data-gs-container']
    ).toBeUndefined();
  });

  it('the stylesheet reads all three, and the shadow rule is level-agnostic', () => {
    const sheet = fs.readFileSync(
      path.join(themeRoot, 'app/styles/01-settings/global-settings.scss'),
      'utf8'
    );
    // one rule, four levels: the level lives in the value, not in the selector
    expect(sheet).toContain('html[data-gs-shadow] :where(');
    expect(sheet).not.toMatch(/html\[data-gs-shadow='(none|soft|medium|strong)'\]/);
    /* the rule reads the ROLE, which the bridge resolves per mode — reading
       `--shadow-card` directly would paint a white glow on a dark card,
       because that ramp is the text ink at a low alpha */
    expect(sheet).toContain('box-shadow: var(--elevation-card) !important');
    expect(sheet).toContain('--elevation-card: var(--shadow-card)');
    expect(sheet).toContain('--elevation-card: var(--shadow-night)');
    expect(sheet).toContain('html[data-gs-heading-weight]');
    expect(sheet).toContain('font-weight: var(--fw-heading) !important');
    expect(sheet).toContain('html[data-gs-container] .container');
  });

  it('the heading rule keeps the two deliberate exceptions out', () => {
    const sheet = fs.readFileSync(
      path.join(themeRoot, 'app/styles/01-settings/global-settings.scss'),
      'utf8'
    );
    const start = sheet.indexOf('html[data-gs-heading-weight]');
    /* the selector wraps across lines, so the slice runs to the opening brace
       of the declaration block rather than to the first `}` (which is a `:not()`) */
    const rule = sheet
      .slice(start, sheet.indexOf('{', start))
      .replace(/\s+/g, ' ')
      .replace(/\(\s+/g, '(')
      .replace(/\s+\)/g, ')');
    // an eyebrow is a small-caps label, a badge is a pill — neither is a title
    for (const excluded of ["[class*='eyebrow']", "[class*='badge']", "[class*='chip']"]) {
      expect(rule, excluded).toContain(`:not(${excluded})`);
    }
  });
});
