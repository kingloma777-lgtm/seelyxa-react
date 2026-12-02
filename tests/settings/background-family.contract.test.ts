// @vitest-environment node
/**
 * The background family — one contract per manifest field.
 *
 * `storeBackground.test.ts` proves the composer's own rules. This file is the
 * FAMILY contract: for each of the 19 `global_bg_*` fields it pins
 *   · what a value emits (variable or attribute),
 *   · what an invalid / empty value emits (nothing, so the store keeps its
 *     previous rendering),
 *   · that a field belonging to one type cannot move another type's output.
 *
 * Written after a measured defect: every media background was invisible in
 * night mode because `html.dark body` (dark.scss) out-ranked the transparency
 * rule on source order. The CSS half is pinned in
 * `tests/styles/background-shell.test.ts`; this file pins the data half.
 */
import { describe, it, expect } from 'vitest';
import {
  globalAttributes,
  globalVars,
  readGlobalSettings,
} from '../../app/lib/storeSettings';
import { backgroundLayer, BACKGROUND_DEFAULTS } from '../../app/lib/storeBackground';

const v = (s: Record<string, unknown>) => globalVars(readGlobalSettings(s));
const a = (s: Record<string, unknown>) => globalAttributes(readGlobalSettings(s));
const layer = (s: Record<string, unknown>) =>
  backgroundLayer(readGlobalSettings(s).background);

const MEDIA_VARS = [
  '--gs-bg-media-day',
  '--gs-bg-media-night',
  '--gs-bg-media-size',
  '--gs-bg-media-position',
  '--gs-bg-media-repeat',
  '--gs-bg-scrim',
  '--gs-bg-scrim-night',
];

const mediaVarsOf = (s: Record<string, unknown>) => {
  const all = v(s);
  return Object.fromEntries(MEDIA_VARS.filter((k) => k in all).map((k) => [k, all[k]]));
};

/* ── 1. the gate ─────────────────────────────────────────────────────────── */
describe('global_bg_type — the gate', () => {
  it('an untouched store emits no background variable and no attribute', () => {
    const vars = v({});
    expect(Object.keys(mediaVarsOf({}))).toHaveLength(0);
    expect(vars['--gs-shell-night']).toBeUndefined();
    expect(a({})['data-bg-media']).toBeUndefined();
    expect(layer({})).toBeNull();
  });

  it('each of the seven types reaches its own mechanism', () => {
    const cases: Array<[string, 'canvas' | 'media' | null]> = [
      ['theme', null],
      ['solid', 'canvas'],
      ['gradient', 'media'],
      ['image', 'media'],
      ['video', 'media'],
      ['scroll', 'media'],
      ['pattern', 'media'],
    ];
    for (const [type, kind] of cases) {
      const s = {
        global_bg_type: type,
        global_bg_image: '/a.jpg',
        global_bg_video: 'https://x.test/a.mp4',
        global_bg_scroll_video: 'https://x.test/a.mp4',
      };
      const vars = v(s);
      const attr = a(s)['data-bg-media'];
      if (kind === 'media') expect(attr, type).toBe(type);
      else expect(attr, type).toBeUndefined();
      if (kind === null) {
        expect(vars['--gs-canvas']).toBeUndefined();
        expect(mediaVarsOf(s)).toEqual({});
      }
      if (kind === 'canvas') {
        expect(vars['--gs-canvas']).toBe(BACKGROUND_DEFAULTS.solid.day);
        expect(mediaVarsOf(s)).toEqual({});
      }
    }
  });
});

/* ── 2. flat colour ──────────────────────────────────────────────────────── */
describe('global_bg_color / global_bg_color_dark', () => {
  it('emits both faces and the night shell', () => {
    const s = {
      global_bg_type: 'solid',
      global_bg_color: '#123456',
      global_bg_color_dark: '#0a1a2a',
    };
    const vars = v(s);
    expect(vars['--gs-canvas']).toBe('#123456');
    expect(vars['--gs-canvas-night']).toBe('#0a1a2a');
    expect(vars['--gs-shell-night']).toBe('#0a1a2a');
    expect(mediaVarsOf(s)).toEqual({});
  });

  it('the night shell is emitted for a flat colour ONLY', () => {
    for (const type of ['theme', 'gradient', 'image', 'pattern']) {
      expect(
        v({ global_bg_type: type, global_bg_image: '/a.jpg' })['--gs-shell-night'],
        type
      ).toBeUndefined();
    }
  });

  it('an unusable colour falls back to the designed default, not to nothing', () => {
    const vars = v({
      global_bg_type: 'solid',
      global_bg_color: 'not-a-colour',
      global_bg_color_dark: 'javascript:alert(1)',
    });
    expect(vars['--gs-canvas']).toBe(BACKGROUND_DEFAULTS.solid.day);
    expect(vars['--gs-canvas-night']).toBe(BACKGROUND_DEFAULTS.solid.night);
  });
});

/* ── 3. gradient ─────────────────────────────────────────────────────────── */
describe('gradient — angle, from, to', () => {
  const base = { global_bg_type: 'gradient' };

  it('composes one linear-gradient with the merchant angle and stops', () => {
    const vars = v({
      ...base,
      global_bg_gradient_angle: 200,
      global_bg_gradient_from: '#ff0000',
      global_bg_gradient_to: '#0000ff',
    });
    expect(vars['--gs-bg-media-day']).toBe(
      'linear-gradient(200deg, #ff0000 0%, #0000ff 100%)'
    );
    expect(vars['--gs-bg-media-night']).toBe(
      'linear-gradient(200deg, color-mix(in srgb, #ff0000 16%, #0b0e14) 0%, color-mix(in srgb, #0000ff 16%, #0b0e14) 100%)'
    );
    expect(vars['--gs-bg-media-size']).toBe('cover');
    expect(vars['--gs-bg-media-position']).toBe('center');
    expect(vars['--gs-bg-media-repeat']).toBe('no-repeat');
    expect(a({ ...base, global_bg_gradient_from: '#ff0000' })['data-bg-media']).toBe('gradient');
  });

  it('the angle is the only field that changes the direction', () => {
    const at0 = v({ ...base, global_bg_gradient_angle: 0 })['--gs-bg-media-day'];
    const at90 = v({ ...base, global_bg_gradient_angle: 90 })['--gs-bg-media-day'];
    expect(at0).toContain('0deg');
    expect(at90).toContain('90deg');
    expect(at0).not.toBe(at90);
  });

  it('a missing or unusable stop falls back to the designed stop', () => {
    const vars = v({ ...base, global_bg_gradient_from: 'nope' });
    expect(vars['--gs-bg-media-day']).toContain(BACKGROUND_DEFAULTS.gradient.from);
    expect(vars['--gs-bg-media-day']).toContain(BACKGROUND_DEFAULTS.gradient.to);
  });

  it('a non-finite angle falls back to the designed angle', () => {
    const vars = v({ ...base, global_bg_gradient_angle: Number.NaN });
    expect(vars['--gs-bg-media-day']).toContain(`${BACKGROUND_DEFAULTS.gradient.angle}deg`);
  });
});

/* ── 4. image ────────────────────────────────────────────────────────────── */
describe('image — source, fill, position, repeat, overlay', () => {
  const base = { global_bg_type: 'image', global_bg_image: '/reference/a.jpg' };

  it('emits the url in both modes and the four placement variables', () => {
    const vars = v({
      ...base,
      global_bg_image_size: 'contain',
      global_bg_image_position: 'top',
      global_bg_image_repeat: 'repeat-x',
    });
    expect(vars['--gs-bg-media-day']).toBe('url("/reference/a.jpg")');
    expect(vars['--gs-bg-media-night']).toBe('url("/reference/a.jpg")');
    expect(vars['--gs-bg-media-size']).toBe('contain');
    expect(vars['--gs-bg-media-position']).toBe('top');
    expect(vars['--gs-bg-media-repeat']).toBe('repeat-x');
  });

  it('every overlay level has its own veil, and night is deeper', () => {
    const expected: Record<string, [string, string]> = {
      none: ['transparent', 'transparent'],
      soft: ['rgb(0 0 0 / 0.28)', 'rgb(0 0 0 / 0.46)'],
      medium: ['rgb(0 0 0 / 0.46)', 'rgb(0 0 0 / 0.64)'],
      strong: ['rgb(0 0 0 / 0.66)', 'rgb(0 0 0 / 0.84)'],
    };
    for (const [level, [day, night]] of Object.entries(expected)) {
      const vars = v({ ...base, global_bg_image_overlay: level });
      expect(vars['--gs-bg-scrim'], level).toBe(day);
      expect(vars['--gs-bg-scrim-night'], level).toBe(night);
    }
  });

  it('an empty source produces no layer and no attribute', () => {
    const s = { global_bg_type: 'image', global_bg_image: '' };
    expect(layer(s)).toBeNull();
    expect(a(s)['data-bg-media']).toBeUndefined();
    expect(mediaVarsOf(s)).toEqual({});
  });

  it('a data: URL is rejected — it would spend the preview budget', () => {
    const s = { global_bg_type: 'image', global_bg_image: 'data:image/png;base64,AAAA' };
    expect(layer(s)).toBeNull();
    expect(a(s)['data-bg-media']).toBeUndefined();
  });

  it('a javascript: URL is rejected', () => {
    const s = { global_bg_type: 'image', global_bg_image: 'javascript:alert(1)' };
    expect(layer(s)).toBeNull();
  });
});

/* ── 5. video ────────────────────────────────────────────────────────────── */
describe('video — source, poster, devices, overlay', () => {
  const base = {
    global_bg_type: 'video',
    global_bg_video: 'https://x.test/a.mp4',
    global_bg_video_poster: '/reference/a.jpg',
  };

  it('the poster is the layer image and the clip is an element', () => {
    const l = layer(base);
    expect(l?.image).toBe('url("/reference/a.jpg")');
    expect(l?.video).toEqual({
      src: 'https://x.test/a.mp4',
      embed: '',
      poster: '/reference/a.jpg',
      scrub: false,
    });
  });

  it('a pasted link with no scheme is accepted, not silently dropped', () => {
    /* Measured on a real store: `www.youtube.com/watch?v=…` failed `isCssUrl`,
       the layer came back `null`, and the merchant's choice produced no
       element, no attribute and no variables — with nothing said about it. */
    const l = layer({ global_bg_type: 'video', global_bg_video: 'cdn.x.test/a.mp4' });
    expect(l?.video?.src).toBe('https://cdn.x.test/a.mp4');
    expect(l?.video?.embed).toBe('');
  });

  it('a YouTube page link becomes a player, not a <video> it cannot decode', () => {
    for (const link of [
      'https://www.youtube.com/watch?v=XTHsLFnWYFw',
      'www.youtube.com/watch?v=XTHsLFnWYFw',
      'https://youtu.be/XTHsLFnWYFw',
    ]) {
      const l = layer({ global_bg_type: 'video', global_bg_video: link });
      expect(l?.video?.src, link).toBe('');
      expect(l?.video?.embed, link).toContain('youtube-nocookie.com/embed/XTHsLFnWYFw');
    }
  });

  it('the embed is muted, looping and chrome-less — a background, not a player', () => {
    const url = layer({ global_bg_type: 'video', global_bg_video: 'youtu.be/XTHsLFnWYFw' })
      ?.video?.embed as string;
    const params = new URL(url).searchParams;
    expect(params.get('autoplay')).toBe('1');
    expect(params.get('mute')).toBe('1');
    expect(params.get('loop')).toBe('1');
    expect(params.get('playlist')).toBe('XTHsLFnWYFw');
    expect(params.get('controls')).toBe('0');
  });

  it('a YouTube channel is not a video and produces no layer', () => {
    expect(layer({ global_bg_type: 'video', global_bg_video: 'https://youtube.com/@somechannel' }))
      .toBeNull();
  });

  it('without a poster the layer image is none but the clip still ships', () => {
    const l = layer({ global_bg_type: 'video', global_bg_video: 'https://x.test/a.mp4' });
    expect(l?.image).toBe('none');
    expect(l?.video?.src).toBe('https://x.test/a.mp4');
    expect(l?.video?.poster).toBe('');
  });

  it('overlay medium is the default and strong is honoured', () => {
    expect(v(base)['--gs-bg-scrim']).toBe('rgb(0 0 0 / 0.46)');
    expect(v({ ...base, global_bg_video_overlay: 'strong' })['--gs-bg-scrim']).toBe(
      'rgb(0 0 0 / 0.66)'
    );
  });

  it('an empty source produces no layer', () => {
    expect(layer({ global_bg_type: 'video', global_bg_video: '' })).toBeNull();
    expect(a({ global_bg_type: 'video', global_bg_video: '' })['data-bg-media']).toBeUndefined();
  });
});

/* ── 6. scroll ───────────────────────────────────────────────────────────── */
describe('scroll — the scrubbed clip', () => {
  const base = {
    global_bg_type: 'scroll',
    global_bg_scroll_video: 'https://x.test/s.mp4',
    global_bg_scroll_poster: '/reference/a.jpg',
  };

  it('is the same layer as a video, flagged for scrubbing', () => {
    const l = layer(base);
    expect(l?.video?.scrub).toBe(true);
    expect(l?.image).toBe('url("/reference/a.jpg")');
    expect(a(base)['data-bg-media']).toBe('scroll');
  });

  it('a YouTube source cannot be scrubbed, so it plays as a loop instead', () => {
    /* A player owns its own timeline. Painting a still frame that never moves
       would look more broken than an honest loop, and `scrub` would make the
       component write `currentTime` on an element that is not a `<video>`. */
    const l = layer({
      global_bg_type: 'scroll',
      global_bg_scroll_video: 'https://www.youtube.com/watch?v=XTHsLFnWYFw',
    });
    expect(l?.video?.scrub).toBe(false);
    expect(l?.video?.src).toBe('');
    expect(l?.video?.embed).toContain('/embed/XTHsLFnWYFw');
  });

  it('DOCUMENTED GAP: the scroll type has no overlay field and is pinned to medium', () => {
    /* `storeBackground.ts` reads `bg.video.overlay` for the video type and
       hard-codes 'medium' for scroll. Setting the video overlay must NOT move
       the scroll veil — this test exists so the gap is a decision, not a drift. */
    expect(v(base)['--gs-bg-scrim']).toBe('rgb(0 0 0 / 0.46)');
    expect(v({ ...base, global_bg_video_overlay: 'none' })['--gs-bg-scrim']).toBe(
      'rgb(0 0 0 / 0.46)'
    );
  });

  it('an empty source produces no layer', () => {
    expect(layer({ global_bg_type: 'scroll', global_bg_scroll_video: '' })).toBeNull();
  });
});

/* ── 7. pattern ──────────────────────────────────────────────────────────── */
describe('pattern — kind, ink, scale, opacity', () => {
  const base = { global_bg_type: 'pattern' };

  it('the five kinds are five different images', () => {
    const images = ['dots', 'grid', 'lines', 'linen', 'grain'].map(
      (k) => layer({ ...base, global_bg_pattern: k })?.image
    );
    expect(new Set(images).size).toBe(5);
    expect(layer({ ...base, global_bg_pattern: 'dots' })?.image).toBe(
      'radial-gradient(color-mix(in srgb, #2b2620 8%, transparent) 1.5px, transparent 1.6px)'
    );
    expect(layer({ ...base, global_bg_pattern: 'grid' })?.image).toContain(
      'linear-gradient(90deg'
    );
    expect(layer({ ...base, global_bg_pattern: 'grain' })?.image).toContain('data:image/svg+xml');
  });

  it('the tile size follows the scale and repeats', () => {
    const l = layer({ ...base, global_bg_pattern: 'dots', global_bg_pattern_scale: 40 });
    expect(l?.size).toBe('40px 40px');
    expect(l?.repeat).toBe('repeat');
    expect(l?.position).toBe('center');
  });

  it('the scale is clamped to a usable tile', () => {
    expect(layer({ ...base, global_bg_pattern_scale: 1 })?.size).toBe('6px 6px');
    expect(layer({ ...base, global_bg_pattern_scale: 500 })?.size).toBe('120px 120px');
  });

  it('the ink carries the merchant colour and opacity, day and night', () => {
    const vars = v({
      ...base,
      global_bg_pattern_color: '#ff0000',
      global_bg_pattern_opacity: 40,
    });
    expect(vars['--gs-bg-media-day']).toContain('color-mix(in srgb, #ff0000 40%, transparent)');
    expect(vars['--gs-bg-media-night']).toContain(
      'color-mix(in srgb, color-mix(in srgb, #ff0000 55%,'
    );
  });

  it('opacity is clamped to 0–100', () => {
    expect(v({ ...base, global_bg_pattern_opacity: 400 })['--gs-bg-media-day']).toContain(' 100%,');
    expect(v({ ...base, global_bg_pattern_opacity: -5 })['--gs-bg-media-day']).toContain(' 0%,');
  });
});

/* ── 8. isolation between types ──────────────────────────────────────────── */
describe('types do not leak into each other', () => {
  it('image fields set while the type is gradient change nothing', () => {
    const plain = v({ global_bg_type: 'gradient' });
    const noisy = v({
      global_bg_type: 'gradient',
      global_bg_image: '/reference/a.jpg',
      global_bg_image_size: 'contain',
      global_bg_image_overlay: 'strong',
      global_bg_video: 'https://x.test/a.mp4',
      global_bg_pattern: 'grid',
    });
    expect(noisy).toEqual(plain);
  });

  it('switching gradient → solid drops every media variable', () => {
    const vars = v({
      global_bg_type: 'solid',
      global_bg_gradient_from: '#ff0000',
      global_bg_gradient_to: '#0000ff',
      global_bg_gradient_angle: 45,
      global_bg_image: '/reference/a.jpg',
    });
    expect(mediaVarsOf({
      global_bg_type: 'solid',
      global_bg_image: '/reference/a.jpg',
    })).toEqual({});
    expect(vars['--gs-canvas']).toBe(BACKGROUND_DEFAULTS.solid.day);
  });

  it('switching solid → pattern drops the night shell', () => {
    const vars = v({
      global_bg_type: 'pattern',
      global_bg_color: '#123456',
      global_bg_color_dark: '#0a1a2a',
    });
    expect(vars['--gs-shell-night']).toBeUndefined();
    expect(vars['--gs-canvas']).toBeUndefined();
    expect(vars['--gs-bg-media-day']).toBeTruthy();
  });
});
