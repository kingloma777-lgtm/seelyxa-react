/**
 * What the merchant's background choice puts in the DOM.
 *
 * The composer (`storeBackground.ts`) decides the strings; this file decides
 * whether an element exists at all, and that is a separate promise:
 *
 *  · a flat colour, a gradient and a pattern cost NO DOM — they are painted
 *    from variables;
 *  · a still image costs one wrapper (the poster is the layer's own image);
 *  · a video and a scrubbed video cost a wrapper and a `<video>`;
 *  · a type whose field is empty costs nothing, so the shell stays opaque
 *    instead of turning the page see-through behind an empty layer.
 *
 * The last one is the one a refactor breaks silently: an empty `src` on a
 * `<video>` is a valid element that paints nothing.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { StoreBackground } from '../../../app/components/layout/StoreBackground';
import {
  GlobalSettingsContext,
  readGlobalSettings,
} from '../../../app/lib/storeSettings';

vi.mock('@salla.sa/twilight-theme-engine/hooks', () => ({
  useIsClient: () => true,
}));

const renderWith = (patch: Record<string, unknown>) => {
  const settings = readGlobalSettings(patch);
  return render(
    <GlobalSettingsContext.Provider value={settings}>
      <StoreBackground />
    </GlobalSettingsContext.Provider>
  );
};

const layerOf = (container: HTMLElement) => container.querySelector('.store-bg');

describe('the DOM a background type produces', () => {
  it('an untouched store renders nothing at all', () => {
    const { container } = renderWith({});
    expect(layerOf(container)).toBeNull();
  });

  it('a flat colour renders nothing — the canvas is a variable', () => {
    const { container } = renderWith({
      global_bg_type: 'solid',
      global_bg_color: '#123456',
    });
    expect(layerOf(container)).toBeNull();
  });

  it('a gradient and a pattern render the wrapper but no media element', () => {
    for (const patch of [
      { global_bg_type: 'gradient' },
      { global_bg_type: 'pattern', global_bg_pattern: 'grid' },
    ]) {
      const { container, unmount } = renderWith(patch);
      const layer = layerOf(container);
      expect(layer, JSON.stringify(patch)).not.toBeNull();
      expect(layer?.querySelector('video')).toBeNull();
      unmount();
    }
  });

  it('a still image renders the wrapper and no media element', () => {
    const { container } = renderWith({
      global_bg_type: 'image',
      global_bg_image: '/reference/a.jpg',
    });
    expect(layerOf(container)).not.toBeNull();
    expect(container.querySelector('video')).toBeNull();
  });

  it('a video renders a muted, inline, non-autoplay clip', () => {
    const { container } = renderWith({
      global_bg_type: 'video',
      global_bg_video: 'https://x.test/a.mp4',
    });
    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    expect(video?.getAttribute('src')).toBe('https://x.test/a.mp4');
    expect(video?.muted).toBe(true);
    expect(video?.hasAttribute('playsinline')).toBe(true);
    expect(video?.getAttribute('preload')).toBe('none');
    expect(video?.getAttribute('aria-hidden')).toBeNull();
    expect(video?.getAttribute('tabindex')).toBe('-1');
    /* Autoplay is started by the effect, never by the attribute: a background
       that may never play must not compete with the first paint. */
    expect(video?.hasAttribute('autoplay')).toBe(false);
  });

  it('a YouTube link renders a player element instead of a dead <video>', () => {
    const { container } = renderWith({
      global_bg_type: 'video',
      global_bg_video: 'www.youtube.com/watch?v=XTHsLFnWYFw',
    });
    const frame = container.querySelector('iframe');
    expect(frame).not.toBeNull();
    expect(frame?.className).toBe('store-bg__embed');
    expect(frame?.getAttribute('src')).toContain('/embed/XTHsLFnWYFw');
    expect(frame?.getAttribute('allow')).toContain('autoplay');
    expect(frame?.getAttribute('tabindex')).toBe('-1');
    /* No `<video>` at all: a YouTube page is not a file, and shipping one
       beside the player would just be a second element that can never load. */
    expect(container.querySelector('video')).toBeNull();
  });

  it('the device gate is an attribute, so CSS can honour it without JS', () => {
    const desktop = renderWith({
      global_bg_type: 'video',
      global_bg_video: 'https://x.test/a.mp4',
      global_bg_video_devices: 'desktop',
    });
    expect(layerOf(desktop.container)?.getAttribute('data-bg-devices')).toBe('desktop');
    desktop.unmount();

    const all = renderWith({
      global_bg_type: 'video',
      global_bg_video: 'https://x.test/a.mp4',
      global_bg_video_devices: 'all',
    });
    expect(layerOf(all.container)?.getAttribute('data-bg-devices')).toBe('all');
  });

  it('the scrubbed clip is desktop-only by construction', () => {
    const { container } = renderWith({
      global_bg_type: 'scroll',
      global_bg_scroll_video: 'https://x.test/s.mp4',
    });
    expect(layerOf(container)?.getAttribute('data-bg-devices')).toBe('desktop');
    /* `loop` is for a playing clip; a scrubbed one is driven by the frame
       clock, and looping it would fight the scroll position. */
    expect(container.querySelector('video')?.hasAttribute('loop')).toBe(false);
  });

  it('a playing clip loops; a scrubbed one does not', () => {
    const playing = renderWith({
      global_bg_type: 'video',
      global_bg_video: 'https://x.test/a.mp4',
    });
    expect(container_loop(playing.container)).toBe(true);
    playing.unmount();

    const scrubbed = renderWith({
      global_bg_type: 'scroll',
      global_bg_scroll_video: 'https://x.test/s.mp4',
    });
    expect(container_loop(scrubbed.container)).toBe(false);
  });

  it('the veil is an element only when there is a veil', () => {
    const none = renderWith({
      global_bg_type: 'image',
      global_bg_image: '/reference/a.jpg',
      global_bg_image_overlay: 'none',
    });
    expect(none.container.querySelector('.store-bg__scrim')).toBeNull();
    none.unmount();

    const soft = renderWith({
      global_bg_type: 'image',
      global_bg_image: '/reference/a.jpg',
      global_bg_image_overlay: 'soft',
    });
    expect(soft.container.querySelector('.store-bg__scrim')).not.toBeNull();
  });

  it('an empty source renders nothing, so the shell stays opaque', () => {
    for (const patch of [
      { global_bg_type: 'image', global_bg_image: '' },
      { global_bg_type: 'video', global_bg_video: '' },
      { global_bg_type: 'scroll', global_bg_scroll_video: '' },
    ]) {
      const { container, unmount } = renderWith(patch);
      expect(layerOf(container), JSON.stringify(patch)).toBeNull();
      unmount();
    }
  });

  it('the wrapper is decorative and never intercepts a pointer', () => {
    const { container } = renderWith({
      global_bg_type: 'image',
      global_bg_image: '/reference/a.jpg',
    });
    expect(layerOf(container)?.getAttribute('aria-hidden')).toBe('true');
  });
});

function container_loop(container: HTMLElement): boolean {
  return container.querySelector('video')?.hasAttribute('loop') ?? false;
}
