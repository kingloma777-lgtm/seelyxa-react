// @vitest-environment node
/**
 * The page background and the per-element colours — the rules the rest of the
 * system leans on.
 *
 * `global-effects.test.ts` proves every control reaches the resolver. This file
 * proves the things that would still be wrong with a control that reaches it:
 *
 *  - one element moving must not move its neighbours (the whole point of
 *    splitting the surface preset);
 *  - `inherit` must emit nothing, and going BACK to inherit must return the
 *    current preset, not the value that was there when the override was written;
 *  - an invalid colour is not an override, and an unsafe URL is not a source;
 *  - the background types do not share a mechanism, so each one is asserted on
 *    its own terms rather than through a common shape.
 */
import { describe, it, expect } from 'vitest';
import {
  GLOBAL_SETTINGS_DEFAULTS,
  globalAttributes,
  globalVars,
  readGlobalSettings,
} from '../../app/lib/storeSettings';
import { backgroundLayer, BACKGROUND_DEFAULTS } from '../../app/lib/storeBackground';

const vars = (settings: Record<string, unknown>) => globalVars(readGlobalSettings(settings));
const attrs = (settings: Record<string, unknown>) => globalAttributes(readGlobalSettings(settings));

describe('the elements are independent', () => {
  it('moving surface 2 leaves 1, 3 and the muted ink exactly where they were', () => {
    const before = vars({ global_surface_preset: 'warm' });
    const after = vars({
      global_surface_preset: 'warm',
      global_surface_2_mode: 'custom',
      global_surface_2_color: '#102030',
    });

    expect(after['--gs-surface-2']).toBe('#102030');
    expect(after['--gs-surface-1']).toBe(before['--gs-surface-1']);
    expect(after['--gs-surface-3']).toBe(before['--gs-surface-3']);
    expect(after['--gs-ink-3']).toBe(before['--gs-ink-3']);
    expect(after['--gs-canvas']).toBe(before['--gs-canvas']);
  });

  it('the muted ink is not a property of the background family', () => {
    const only = vars({
      global_muted_text_mode: 'custom',
      global_muted_text_color: '#101010',
      global_muted_text_color_dark: '#f0f0f0',
    });
    expect(only).toEqual({ '--gs-ink-3': '#101010', '--gs-ink-3-night': '#f0f0f0' });
  });

  it('an element on inherit writes nothing at all', () => {
    expect(vars({ global_surface_1_mode: 'inherit', global_surface_1_color: '#ff0000' })).toEqual({});
  });

  it('a custom colour wins over the preset for that element only', () => {
    const out = vars({
      global_surface_preset: 'warm',
      global_surface_1_mode: 'custom',
      global_surface_1_color: '#ff0000',
      global_surface_1_color_dark: '#220000',
    });
    expect(out['--gs-surface-1']).toBe('#ff0000');
    expect(out['--gs-surface-1-night']).toBe('#220000');
    // the preset still owns everything the merchant did not touch
    expect(out['--gs-surface-2']).toBe('#f4efe6');
    expect(out['--gs-canvas']).toBe('#faf7f2');
  });

  it('going back to inherit returns the CURRENT preset, not the old override', () => {
    const overridden = vars({
      global_surface_preset: 'warm',
      global_surface_1_mode: 'custom',
      global_surface_1_color: '#ff0000',
    });
    expect(overridden['--gs-surface-1']).toBe('#ff0000');

    // the merchant changes the preset AND clears the override in one save
    const cleared = vars({
      global_surface_preset: 'cool',
      global_surface_1_mode: 'inherit',
      global_surface_1_color: '#ff0000',
    });
    expect(cleared['--gs-surface-1']).toBe('#ffffff');
    expect(cleared['--gs-surface-1']).not.toBe('#ff0000');
  });

  it('an invalid colour is not an override', () => {
    expect(
      vars({ global_surface_1_mode: 'custom', global_surface_1_color: 'javascript:alert(1)' })
    ).toEqual({});
    expect(vars({ global_surface_1_mode: 'custom', global_surface_1_color: ';background:red' })).toEqual(
      {}
    );
  });

  it('a custom surface 1 reaches the card, a custom surface 2 reaches the photo well', () => {
    const out = vars({
      global_surface_1_mode: 'custom',
      global_surface_1_color: '#fffdf8',
      global_surface_1_color_dark: '#1d1812',
      global_surface_2_mode: 'custom',
      global_surface_2_color: '#f4efe6',
      global_surface_2_color_dark: '#241e17',
    });
    expect(out['--gs-card-surface']).toBe('var(--gs-surface-1)');
    expect(out['--gs-card-image-day']).toBe('#f4efe6');
    expect(out['--gs-card-image-night']).toBe('#241e17');
  });

  it('the defaults are all inherit, so a store that never opens the panel is untouched', () => {
    expect(GLOBAL_SETTINGS_DEFAULTS.surfaces.s1.mode).toBe('inherit');
    expect(GLOBAL_SETTINGS_DEFAULTS.surfaces.s2.mode).toBe('inherit');
    expect(GLOBAL_SETTINGS_DEFAULTS.surfaces.s3.mode).toBe('inherit');
    expect(GLOBAL_SETTINGS_DEFAULTS.muted.mode).toBe('inherit');
    expect(globalVars(GLOBAL_SETTINGS_DEFAULTS)).toEqual({});
  });
});

describe('the page background is a type, not a colour', () => {
  it('a flat colour moves the canvas and nothing else', () => {
    const out = vars({ global_bg_type: 'solid', global_bg_color: '#123456', global_bg_color_dark: '#101010' });
    expect(out['--gs-canvas']).toBe('#123456');
    expect(out['--gs-canvas-night']).toBe('#101010');
    expect(out['--gs-bg-media-day']).toBeUndefined();
    expect(attrs({ global_bg_type: 'solid' })).toEqual({});
  });

  it('a gradient composes both faces and needs no element', () => {
    const out = vars({
      global_bg_type: 'gradient',
      global_bg_gradient_angle: 90,
      global_bg_gradient_from: '#faf7f2',
      global_bg_gradient_to: '#eee6d7',
    });
    expect(out['--gs-bg-media-day']).toBe(
      'linear-gradient(90deg, #faf7f2 0%, #eee6d7 100%)'
    );
    expect(out['--gs-bg-media-night']).toContain('color-mix');
    expect(out['--gs-bg-media-night']).toContain('#0b0e14');
    expect(out['--gs-bg-scrim']).toBe('transparent');
    expect(attrs({ global_bg_type: 'gradient' })).toEqual({ 'data-bg-media': 'gradient' });
  });

  it('a pattern is drawn from code and requests no file', () => {
    const out = vars({
      global_bg_type: 'pattern',
      global_bg_pattern: 'grid',
      global_bg_pattern_color: '#2b2620',
      global_bg_pattern_scale: 20,
      global_bg_pattern_opacity: 10,
    });
    const image = out['--gs-bg-media-day'];
    expect(image).toContain('linear-gradient');
    expect(image).not.toContain('http');
    expect(out['--gs-bg-media-size']).toBe('20px 20px');
    expect(out['--gs-bg-media-repeat']).toBe('repeat');
  });

  it('an image carries its size, position, repeat and veil', () => {
    const out = vars({
      global_bg_type: 'image',
      global_bg_image: 'https://cdn.example.com/bg.jpg',
      global_bg_image_size: 'contain',
      global_bg_image_position: 'top',
      global_bg_image_repeat: 'repeat-x',
      global_bg_image_overlay: 'strong',
    });
    expect(out['--gs-bg-media-day']).toBe('url("https://cdn.example.com/bg.jpg")');
    expect(out['--gs-bg-media-size']).toBe('contain');
    expect(out['--gs-bg-media-position']).toBe('top');
    expect(out['--gs-bg-media-repeat']).toBe('repeat-x');
    expect(out['--gs-bg-scrim']).toMatch(/^rgb\(0 0 0 \/ 0\.\d+\)$/);
    // night is the same photo under a heavier veil, not a second upload
    expect(out['--gs-bg-media-night']).toBe(out['--gs-bg-media-day']);
    expect(out['--gs-bg-scrim-night']).not.toBe(out['--gs-bg-scrim']);
  });

  it('a video paints its poster as the layer image, so hiding the video leaves a page', () => {
    const out = vars({
      global_bg_type: 'video',
      global_bg_video: 'https://cdn.example.com/bg.mp4',
      global_bg_video_poster: 'https://cdn.example.com/poster.jpg',
      global_bg_video_overlay: 'medium',
    });
    expect(out['--gs-bg-media-day']).toBe('url("https://cdn.example.com/poster.jpg")');
    expect(
      attrs({ global_bg_type: 'video', global_bg_video: 'https://cdn.example.com/bg.mp4' })
    ).toEqual({ 'data-bg-media': 'video' });
  });

  it('an unsafe or empty source produces no layer and no attribute', () => {
    for (const src of ['', 'javascript:alert(1)', 'https://cdn.example.com/a b.jpg', 'data:text/html,x']) {
      expect(backgroundLayer({ ...BACKGROUND_DEFAULTS, type: 'image', image: { ...BACKGROUND_DEFAULTS.image, src } })).toBeNull();
      expect(attrs({ global_bg_type: 'image', global_bg_image: src })).toEqual({});
    }
  });

  it('the shipped type paints nothing, so an untouched store keeps its shell opaque', () => {
    expect(attrs({})).toEqual({});
    expect(vars({ global_bg_type: 'theme' })).toEqual({});
  });

  it('the scrub type is the same source with a different mechanism', () => {
    const still = backgroundLayer({
      ...BACKGROUND_DEFAULTS,
      type: 'video',
      video: { ...BACKGROUND_DEFAULTS.video, src: 'https://cdn.example.com/a.mp4' },
    });
    const scrub = backgroundLayer({
      ...BACKGROUND_DEFAULTS,
      type: 'scroll',
      scroll: { src: 'https://cdn.example.com/a.mp4', poster: '' },
    });
    expect(still?.video?.scrub).toBe(false);
    expect(scrub?.video?.scrub).toBe(true);
  });
});
