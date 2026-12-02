// @vitest-environment node
/**
 * Isolation and inheritance — the priority chain, tested as a chain.
 *
 * `element-separation.test.ts` already proves the four surfaces cannot write
 * each other's variables. This file proves the OTHER half of the contract, the
 * one a merchant experiences as "the setting does not work":
 *
 *     component override → global setting → Salla runtime → theme token
 *
 * Each case is written as a negative claim — "changing X must NOT move Y" —
 * because that is the failure that ships. A missing variable throws or paints
 * nothing visible; a WRONG variable paints a plausible storefront where one
 * control silently edits something it does not own. No screenshot catches it,
 * because every screenshot looks like a valid store.
 *
 * The accent cases are here specifically because the accent used to reach only
 * 7 of 88 consumers: the header moved and the cart did not, which reads as
 * "the colour works" on the home page and as a bug one page later.
 */
import { describe, it, expect } from 'vitest';
import {
  readGlobalSettings,
  globalVars,
  globalAttributes,
  GLOBAL_VAR_NAMES,
  GLOBAL_ATTR_NAMES,
  GLOBAL_SETTINGS_DEFAULTS,
  SURFACE_PRESETS,
  TEXT_TONES,
} from '../../app/lib/storeSettings';

/** The keys one call emits, for set-comparison between two settings. */
const keys = (settings: Record<string, unknown>): Set<string> =>
  new Set(Object.keys(globalVars(readGlobalSettings(settings))));

describe('the accent owns the accent and nothing else', () => {
  it('a custom accent emits `--gs-accent` and no palette variable', () => {
    const vars = globalVars(
      readGlobalSettings({ global_accent_mode: 'custom', global_accent_color: '#c0392b' })
    );

    expect(vars['--gs-accent']).toBe('#c0392b');

    //  no surface, canvas, ink or line may move because the accent changed
    for (const key of Object.keys(vars)) {
      expect(key, key).not.toMatch(/--gs-(surface|canvas|ink|line)/);
    }
  });

  it('the accent does not drag the surfaces along, and vice versa', () => {
    const withAccent = keys({ global_accent_mode: 'custom', global_accent_color: '#c0392b' });
    const withSurfaces = keys({
      global_surface_1_mode: 'custom',
      global_surface_1_color: '#fffdf8',
    });

    // disjoint: neither decision can explain the other's variables
    for (const key of withAccent) expect(withSurfaces.has(key), key).toBe(false);
    for (const key of withSurfaces) expect(withAccent.has(key), key).toBe(false);
  });

  it('`mode = custom` without a usable colour decides nothing', () => {
    // half a decision is not a decision — and the surfaces must stay untouched
    for (const accent of ['', '   ', 'not-a-colour', '#12']) {
      const vars = globalVars(
        readGlobalSettings({ global_accent_mode: 'custom', global_accent_color: accent })
      );
      expect(vars['--gs-accent'], accent).toBeUndefined();
    }
  });

  it('a colour with the mode left on `salla` is ignored, not applied', () => {
    const vars = globalVars(readGlobalSettings({ global_accent_color: '#c0392b' }));
    expect(vars['--gs-accent']).toBeUndefined();
  });
});

describe('the page background does not repaint the cards', () => {
  it('a flat page colour never writes a card or surface variable', () => {
    const vars = globalVars(
      readGlobalSettings({
        global_bg_type: 'solid',
        global_bg_color: '#f4efe6',
        global_bg_color_dark: '#17120d',
      })
    );

    expect(vars['--gs-canvas']).toBe('#f4efe6');
    for (const key of Object.keys(vars)) {
      expect(key, key).not.toMatch(/--gs-(surface|card-image)/);
    }
  });

  it('a background image layer never writes an ink or a surface', () => {
    const vars = globalVars(
      readGlobalSettings({
        global_bg_type: 'image',
        global_bg_image: 'https://cdn.example.com/bg.jpg',
      })
    );

    for (const key of Object.keys(vars)) {
      expect(key, key).not.toMatch(/--gs-(surface|ink|line)/);
    }
  });

  it('the page background does not disturb the typography', () => {
    const vars = globalVars(readGlobalSettings({ global_bg_type: 'gradient' }));
    expect(vars['--type-scale']).toBeUndefined();
    expect(vars['--line-scale']).toBeUndefined();
    expect(vars['--font-body']).toBeUndefined();
    expect(vars['--font-heading']).toBeUndefined();
  });
});

describe('the muted ink and the reading ink are separate owners', () => {
  it('changing the muted ink never moves the primary or secondary text', () => {
    const vars = globalVars(
      readGlobalSettings({ global_muted_text_mode: 'custom', global_muted_text_color: '#123456' })
    );

    expect(vars['--gs-ink-3']).toBe('#123456');
    expect(vars['--gs-ink-1']).toBeUndefined();
    expect(vars['--gs-ink-2']).toBeUndefined();
  });

  it('changing the text tone never moves the muted ink', () => {
    // the documented trap: `--ink-3` belongs to the surface family, so a tone
    // that also claimed it would make two settings fight over one variable
    for (const tone of ['strong', 'soft', 'warm'] as const) {
      const vars = globalVars(readGlobalSettings({ global_text_tone: tone }));
      expect(vars['--gs-ink-1'], tone).toBe(TEXT_TONES[tone].ink1);
      expect(vars['--gs-ink-3'], tone).toBeUndefined();
      expect(vars['--gs-ink-3-night'], tone).toBeUndefined();
    }
  });
});

describe('the palette family and the element overrides', () => {
  it('a preset fills an element that stayed on `inherit`', () => {
    const vars = globalVars(readGlobalSettings({ global_surface_preset: 'warm' }));
    expect(vars['--gs-surface-1']).toBe(SURFACE_PRESETS.warm.s1);
    expect(vars['--gs-surface-1-night']).toBe(SURFACE_PRESETS.warm.night.s1);
  });

  it('a custom element ignores the preset for ITS own variable only', () => {
    const vars = globalVars(
      readGlobalSettings({
        global_surface_preset: 'warm',
        global_surface_2_mode: 'custom',
        global_surface_2_color: '#00ff00',
      })
    );

    // surface 2 is the merchant's…
    expect(vars['--gs-surface-2']).toBe('#00ff00');
    // …and its siblings still follow the preset they were left on
    expect(vars['--gs-surface-1']).toBe(SURFACE_PRESETS.warm.s1);
    expect(vars['--gs-surface-3']).toBe(SURFACE_PRESETS.warm.s3);
  });

  it('returning to `inherit` restores the preset, not the old custom value', () => {
    const custom = globalVars(
      readGlobalSettings({ global_surface_1_mode: 'custom', global_surface_1_color: '#00ff00' })
    );
    const inherited = globalVars(
      readGlobalSettings({ global_surface_1_mode: 'inherit', global_surface_preset: 'cool' })
    );

    expect(custom['--gs-surface-1']).toBe('#00ff00');
    // re-inheriting reads the CURRENT global, never the value it had before
    expect(inherited['--gs-surface-1']).toBe(SURFACE_PRESETS.cool.s1);
  });
});

describe('typography, layout and elevation stay in their lanes', () => {
  it('the type scale does not move a radius, a shadow or a button', () => {
    const vars = globalVars(readGlobalSettings({ global_type_scale: '115' }));
    expect(vars['--type-scale']).toBe('1.15');
    for (const key of Object.keys(vars)) {
      expect(key, key).not.toMatch(/radius|shadow|--btn-/);
    }
  });

  it('a button setting never moves the page type scale', () => {
    const vars = globalVars(
      readGlobalSettings({ global_button_height: '48', global_button_size: 'lg' })
    );
    expect(vars['--btn-h']).toBe('48px');
    expect(vars['--type-scale']).toBeUndefined();
  });

  it('shadows and radius are independent decisions', () => {
    const vars = globalVars(readGlobalSettings({ global_shadow: 'none', global_radius: '22' }));
    expect(vars['--gs-radius']).toBe('22px');
    expect(vars['--shadow-md']).toBe('0 0 #0000');
  });
});

describe('night never corrupts day', () => {
  it('every palette setting writes its night face beside its day face', () => {
    const vars = globalVars(readGlobalSettings({ global_surface_preset: 'neutral' }));

    // a day value with no night pair would keep a paper-white panel on a
    // #0b0e14 canvas after dark, which is a rendering bug, not a preference
    for (const role of ['surface-1', 'surface-2', 'surface-3', 'ink-3'] as const) {
      expect(vars[`--gs-${role}`], role).toBeTruthy();
      expect(vars[`--gs-${role}-night`], role).toBeTruthy();
      expect(vars[`--gs-${role}-night`], role).not.toBe(vars[`--gs-${role}`]);
    }
  });

  it('an element override rejects the whole pair when the day colour is unusable', () => {
    const vars = globalVars(
      readGlobalSettings({
        global_surface_3_mode: 'custom',
        global_surface_3_color: 'nonsense',
        global_surface_3_color_dark: '#000000',
      })
    );

    // emitting only the night face would make one surface the merchant's by
    // night and the theme's by day — that reads as a bug, not a rejection
    expect(vars['--gs-surface-3']).toBeUndefined();
    expect(vars['--gs-surface-3-night']).toBeUndefined();
  });
});

describe('every emitted name is publishable and cleanable', () => {
  it('the emitted set is a subset of the cleanup list', () => {
    // a variable emitted but not listed would never be cleared when the
    // merchant sets the control back to `theme`, and would pin the old value
    // forever because inline beats every stylesheet rule
    const everything = keys({
      global_accent_mode: 'custom',
      global_accent_color: '#c0392b',
      global_surface_preset: 'warm',
      global_text_tone: 'strong',
      global_border_strength: 'soft',
      global_type_scale: '110',
      global_base_font: 'display',
      global_heading_font: 'main',
      global_heading_weight: '700',
      global_radius: '12',
      global_container: '1280',
      global_gutter: '24',
      global_section_gap: '48',
      global_density: 'compact',
      global_media_radius: 'large',
      global_shadow: 'soft',
      global_button_shape: 'pill',
      global_button_height: '44',
      global_button_size: 'md',
      global_button_weight: '600',
      global_icon_size: '18',
      global_motion_speed: 'calm',
      global_motion_easing: 'soft',
      global_overlay: 'light',
    });

    const listed = new Set<string>(GLOBAL_VAR_NAMES);
    for (const key of everything) expect(listed.has(key), key).toBe(true);
  });

  it('the attribute set is a subset of its cleanup list', () => {
    const attrs = globalAttributes(
      readGlobalSettings({
        global_media_radius: 'round',
        global_button_shape: 'pill',
        global_icon_size: '20',
        global_card_border: false,
        global_shadow: 'soft',
        global_heading_weight: '700',
        global_container: '1440',
        global_reduce_motion: true,
      })
    );

    const listed = new Set<string>(GLOBAL_ATTR_NAMES);
    for (const key of Object.keys(attrs)) expect(listed.has(key), key).toBe(true);
  });
});

/**
 * Amendment item 7. Three settings are named like presets and could easily be
 * mistaken for one another — or, worse, quietly write into each other's
 * variables. Each must own a distinct, non-overlapping slice of the output:
 *
 *   global_surface_preset  → the surface family (canvas + the three faces)
 *   global_text_tone       → the ink family
 *   global_accent_mode     → the accent family (--gs-accent)
 *
 * A preset that leaked into the ink family would make "warm surfaces" silently
 * recolour text; that is the failure this pins.
 */
describe('preset settings own independent variables', () => {
  const base = { ...GLOBAL_SETTINGS_DEFAULTS } as Record<string, unknown>;
  const emit = (patch: Record<string, unknown>) =>
    globalVars(readGlobalSettings({ ...base, ...patch } as never));

  const SURFACE_VARS = ['--gs-surface-1', '--gs-surface-2', '--gs-surface-3'];
  const INK_VARS = ['--gs-ink-1', '--gs-ink-2'];
  const ACCENT_VARS = ['--gs-accent'];

  it('surface preset moves surfaces and never touches ink or accent', () => {
    for (const preset of ['warm', 'cool', 'neutral']) {
      const vars = emit({ global_surface_preset: preset }) as Record<string, string>;
      const touched = [...SURFACE_VARS, ...INK_VARS, ...ACCENT_VARS].filter((k) => k in vars);
      for (const key of touched) {
        expect(SURFACE_VARS.includes(key), `preset ${preset} wrote ${key}`).toBe(true);
      }
      expect(touched.length).toBeGreaterThan(0);
    }
  });

  it('text tone moves ink and never touches surfaces or accent', () => {
    for (const tone of ['strong', 'soft', 'warm']) {
      const vars = emit({ global_text_tone: tone }) as Record<string, string>;
      const touched = [...SURFACE_VARS, ...INK_VARS, ...ACCENT_VARS].filter((k) => k in vars);
      for (const key of touched) {
        expect(INK_VARS.includes(key), `tone ${tone} wrote ${key}`).toBe(true);
      }
      expect(touched.length).toBeGreaterThan(0);
    }
  });

  it('accent mode moves the accent slot and nothing else in the palette', () => {
    const vars = emit({ global_accent_mode: 'custom', global_accent_color: '#123456' }) as Record<
      string,
      string
    >;
    expect(vars['--gs-accent']).toBe('#123456');
    for (const key of [...SURFACE_VARS, ...INK_VARS]) {
      expect(key in vars, `accent wrote ${key}`).toBe(false);
    }
  });

  it('the three families are disjoint and the union is small and named', () => {
    const all = [...SURFACE_VARS, ...INK_VARS, ...ACCENT_VARS];
    expect(new Set(all).size).toBe(all.length);
    const listed = new Set<string>(GLOBAL_VAR_NAMES);
    for (const key of all) expect(listed.has(key), key).toBe(true);
  });
});
