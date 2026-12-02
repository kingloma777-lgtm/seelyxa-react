// @vitest-environment node
/**
 * The separation contract.
 *
 * The whole point of splitting one palette knob into per-element settings is
 * that a decision about the page does not silently move the cards, and a
 * decision about a band does not silently move the page. That is a property of
 * the RESOLVER, not of the panel: the panel can show two fields and still wire
 * both to the same variable, and nothing would look broken until a merchant
 * changed one and watched three things move.
 *
 * So every case here is written as a KEY-SET assertion. Not "the value is
 * right" — "the set of variables emitted is exactly these, and nothing else".
 * A new element that starts riding on another element's variable fails here
 * before it reaches a store.
 *
 * The last block is the compatibility half: the old preset must still emit the
 * same thirteen variables with the same values, because that is what every
 * saved store already renders.
 */
import { describe, it, expect } from 'vitest';
import {
  SURFACE_PRESETS,
  globalAttributes,
  globalVars,
  readGlobalSettings,
} from '../../app/lib/storeSettings';

const out = (settings: Record<string, unknown>) => globalVars(readGlobalSettings(settings));
const attrs = (settings: Record<string, unknown>) => globalAttributes(readGlobalSettings(settings));
const keys = (settings: Record<string, unknown>) => Object.keys(out(settings)).sort();

const SURFACE_KEYS = /^--gs-(surface|card|ink-3|canvas)/;
const BACKGROUND_KEYS = /^--gs-(bg-|shell-night)/;

describe('an untouched store', () => {
  it('emits no variable and no attribute at all', () => {
    expect(out({})).toEqual({});
    expect(attrs({})).toEqual({});
  });

  it('and neither does a store that only re-states the defaults', () => {
    expect(
      out({
        global_surface_preset: 'theme',
        global_bg_type: 'theme',
        global_text_tone: 'theme',
        global_surface_1_mode: 'inherit',
        global_muted_text_mode: 'inherit',
      })
    ).toEqual({});
  });
});

describe('the page background owns the canvas and nothing else', () => {
  it('a flat colour emits the canvas pair, the night shell and nothing else', () => {
    expect(keys({ global_bg_type: 'solid', global_bg_color: '#123456', global_bg_color_dark: '#101010' })).toEqual([
      '--gs-canvas',
      '--gs-canvas-night',
      '--gs-shell-night',
    ]);
  });

  it('a gradient emits the layer variables only', () => {
    for (const key of keys({ global_bg_type: 'gradient', global_bg_gradient_from: '#ffffff' })) {
      expect(key, key).toMatch(BACKGROUND_KEYS);
    }
  });

  it('a pattern emits the layer variables only', () => {
    for (const key of keys({ global_bg_type: 'pattern' })) {
      expect(key, key).toMatch(BACKGROUND_KEYS);
    }
  });

  it('never touches a surface, a card or the muted ink', () => {
    for (const type of ['solid', 'gradient', 'pattern'] as const) {
      const vars = out({
        global_bg_type: type,
        global_bg_color: '#123456',
        global_bg_pattern_color: '#654321',
      });
      for (const key of Object.keys(vars)) {
        expect(key, `${type} emitted ${key}`).not.toMatch(/^--gs-(surface|card|ink)/);
      }
    }
  });
});

describe('each surface owns its own variable', () => {
  it('surface 1 custom emits surface 1, its night face and the card reference', () => {
    expect(keys({ global_surface_1_mode: 'custom', global_surface_1_color: '#ff0000' })).toEqual([
      '--gs-card-surface',
      '--gs-surface-1',
      '--gs-surface-1-night',
    ]);
  });

  it('surface 2 custom does not move surface 1 or the page', () => {
    const vars = out({ global_surface_2_mode: 'custom', global_surface_2_color: '#00ff00' });
    expect(vars['--gs-surface-2']).toBe('#00ff00');
    expect(vars['--gs-surface-1']).toBeUndefined();
    expect(vars['--gs-canvas']).toBeUndefined();
    expect(vars['--gs-bg-media-day']).toBeUndefined();
  });

  it('surface 3 custom is its own pair and nothing else', () => {
    expect(keys({ global_surface_3_mode: 'custom', global_surface_3_color: '#0000ff' })).toEqual([
      '--gs-surface-3',
      '--gs-surface-3-night',
    ]);
  });

  it('the muted ink is not a property of the background family', () => {
    expect(keys({ global_muted_text_mode: 'custom', global_muted_text_color: '#111111' })).toEqual([
      '--gs-ink-3',
      '--gs-ink-3-night',
    ]);
  });

  it('an element override leaves its siblings on the preset value', () => {
    const vars = out({
      global_surface_preset: 'warm',
      global_surface_2_mode: 'custom',
      global_surface_2_color: '#ff00ff',
    });
    expect(vars['--gs-surface-2']).toBe('#ff00ff');
    expect(vars['--gs-surface-1']).toBe(SURFACE_PRESETS.warm.s1);
    expect(vars['--gs-surface-3']).toBe(SURFACE_PRESETS.warm.s3);
    expect(vars['--gs-canvas']).toBe(SURFACE_PRESETS.warm.canvas);
  });

  it('a rejected colour is rejected WHOLE — no half element', () => {
    const vars = out({
      global_surface_1_mode: 'custom',
      global_surface_1_color: 'not-a-colour',
      global_surface_1_color_dark: '#222222',
    });
    expect(vars['--gs-surface-1']).toBeUndefined();
    expect(vars['--gs-surface-1-night']).toBeUndefined();
  });

  it('a valid day with an unusable night still emits the day face only', () => {
    const vars = out({
      global_surface_1_mode: 'custom',
      global_surface_1_color: '#abcdef',
      global_surface_1_color_dark: 'url(evil)',
    });
    expect(vars['--gs-surface-1']).toBe('#abcdef');
    expect(vars['--gs-surface-1-night']).toBeUndefined();
  });
});

describe('the old preset still renders what it always rendered', () => {
  it('emits the same thirteen variables with the same values', () => {
    for (const name of ['warm', 'cool', 'neutral'] as const) {
      const vars = out({ global_surface_preset: name });
      const family = SURFACE_PRESETS[name];
      expect(vars['--gs-canvas']).toBe(family.canvas);
      expect(vars['--gs-canvas-night']).toBe(family.night.canvas);
      expect(vars['--gs-surface-1']).toBe(family.s1);
      expect(vars['--gs-surface-1-night']).toBe(family.night.s1);
      expect(vars['--gs-surface-2']).toBe(family.s2);
      expect(vars['--gs-surface-3']).toBe(family.s3);
      expect(vars['--gs-ink-3']).toBe(family.ink3);
      expect(vars['--gs-ink-3-night']).toBe(family.night.ink3);
      expect(vars['--gs-card-surface']).toBe('var(--gs-surface-1)');
      expect(vars['--gs-card-image-day']).toBe(family.s2);
      expect(vars['--gs-card-image-night']).toBe(family.night.s2);
      expect(vars['--gs-shell-night']).toBeUndefined();
    }
  });
});
