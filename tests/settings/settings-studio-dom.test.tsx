// @vitest-environment jsdom
/**
 * The panel, rendered for real.
 *
 * The other studio tests read the source and the pure model; this one mounts
 * the component, opens it, and drives the actual controls. It is the only place
 * that proves a merchant would SEE a dropdown rather than a text box.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SettingsStudio } from '../../app/components/dev/SettingsStudio';

const manifest = JSON.parse(
  readFileSync(path.join(path.resolve(__dirname, '../..'), 'twilight.json'), 'utf8')
) as { settings: Record<string, unknown>[] };

const posted: { url: string; body: unknown }[] = [];

beforeEach(() => {
  posted.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: unknown, init?: { body?: string }) => {
      if (String(url).endsWith('twilight.json')) {
        return new Response(JSON.stringify(manifest), { status: 200 });
      }
      posted.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
      return new Response('{"ok":true}', { status: 200 });
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-gs-media');
});

async function openPanel(props: { base?: Record<string, unknown> | null } = {}) {
  render(<SettingsStudio preview={null} base={props.base ?? null} />);
  const fab = await screen.findByRole('button', { name: 'فتح لوحة إعدادات الثيم' });
  fireEvent.click(fab);
  const dialog = await screen.findByRole('dialog');
  /* The panel only renders its fields once twilight.json has loaded. */
  await waitFor(() => expect(screen.getAllByRole('combobox').length).toBeGreaterThan(0));
  return dialog;
}

describe('settings studio, mounted', () => {
  it('opens as a modal dialog and closes on Escape', async () => {
    const dialog = await openPanel();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.className).toContain('ss-panel');

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 2000 });
  });

  it('closes when the scrim is clicked', async () => {
    const dialog = await openPanel();
    const scrim = document.querySelector('.ss-scrim');
    expect(scrim).not.toBeNull();
    fireEvent.click(scrim!);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 2000 });
    expect(dialog).toBeTruthy();
  });

  it('renders a dropdown, not a text box, for every enumerated setting', async () => {
    await openPanel();
    const enumerated = manifest.settings.filter(
      (row) => row.type === 'items' && typeof row.id === 'string'
    );
    expect(enumerated.length).toBeGreaterThan(30);

    /* Every dropdown that is on screen is a real select whose options come
       from the manifest, with the manifest's Arabic labels. */
    const selects = screen.getAllByRole('combobox') as HTMLSelectElement[];
    for (const select of selects) {
      expect(select.tagName).toBe('SELECT');
      expect(select.options.length).toBeGreaterThan(1);
      for (const option of Array.from(select.options)) {
        expect(option.value).not.toBe('');
        expect(option.textContent).not.toBe('');
      }
    }

    /* And the specific one the brief calls out. */
    const weight = screen.getByLabelText('سُمك العناوين') as HTMLSelectElement;
    expect(weight.tagName).toBe('SELECT');
    expect(Array.from(weight.options).map((option) => option.value)).toEqual([
      'theme',
      '600',
      '700',
      '800',
    ]);
  });

  it('writes the option value, never the label, when a dropdown changes', async () => {
    await openPanel();
    const weight = screen.getByLabelText('سُمك العناوين') as HTMLSelectElement;
    fireEvent.change(weight, { target: { value: '800' } });

    await waitFor(() => expect(posted.length).toBeGreaterThan(0), { timeout: 3000 });
    const body = posted[posted.length - 1].body as { state: { settings: Record<string, unknown> } };
    expect(body.state.settings.global_heading_weight).toBe('800');
  });

  it('renders colours as colour pickers and switches as switches', async () => {
    await openPanel();
    const colours = document.querySelectorAll('input[type="color"]');
    expect(colours.length).toBeGreaterThan(0);
    const switches = document.querySelectorAll('[role="switch"]');
    expect(switches.length).toBeGreaterThan(0);
    for (const control of Array.from(switches)) {
      expect(control.getAttribute('aria-checked')).toMatch(/^(true|false)$/);
    }
  });

  it('hides a gated field until its gate matches, like the hosted editor', async () => {
    await openPanel();
    /* global_bg_gradient_angle is gated on global_bg_type = gradient. */
    expect(screen.queryByText('global_bg_gradient_angle')).toBeNull();

    const type = screen.getByLabelText('نوع الخلفية') as HTMLSelectElement;
    fireEvent.change(type, { target: { value: 'gradient' } });

    await waitFor(() =>
      expect(screen.getByText('global_bg_gradient_angle')).toBeTruthy()
    );
    expect(screen.getByLabelText('زاوية التدرّج (درجة)')).toBeTruthy();
  });


  /**
   * "I change a value and the store does not move" — the engine does merge the
   * preview and the layout does re-apply the variables, but that is a websocket
   * round trip. The panel now paints the change itself through the same
   * `applyGlobalSettings` the server render uses, so the store moves on the
   * same keystroke that changed the control.
   */
  it('paints a change on the page before the save has come back', async () => {
    await openPanel();
    expect(document.documentElement.style.getPropertyValue('--gs-radius')).toBe('');

    /* The group is collapsed by default; the search opens every match. */
    fireEvent.change(screen.getByLabelText('بحث في الإعدادات'), {
      target: { value: 'استدارة الزوايا' },
    });
    const radius = screen.getByLabelText('استدارة الزوايا') as HTMLSelectElement;
    const before = posted.length;
    fireEvent.change(radius, { target: { value: '18' } });

    expect(document.documentElement.style.getPropertyValue('--gs-radius')).toBe('18px');
    /* Painted on the same tick — the POST is still sitting in the debounce. */
    expect(posted.length).toBe(before);
  });

  it('does not repaint the store saved values with theme defaults', async () => {
    await openPanel({ base: { global_gutter: '32' } });
    expect(document.documentElement.style.getPropertyValue('--gs-gutter')).toBe('32px');

    fireEvent.change(screen.getByLabelText('بحث في الإعدادات'), {
      target: { value: 'استدارة الزوايا' },
    });
    const radius = screen.getByLabelText('استدارة الزوايا') as HTMLSelectElement;
    fireEvent.change(radius, { target: { value: '12' } });

    /* The touched key moved, the untouched one kept the merchant's value. */
    expect(document.documentElement.style.getPropertyValue('--gs-radius')).toBe('12px');
    expect(document.documentElement.style.getPropertyValue('--gs-gutter')).toBe('32px');
  });

  it('never touches the page scroll position when it opens', async () => {
    const before = document.documentElement.getAttribute('style') ?? '';
    await openPanel();
    const after = document.documentElement.getAttribute('style') ?? '';
    expect(after).not.toMatch(/overflow/);
    expect(before).not.toMatch(/overflow/);
  });

  it('never rewrites a stored value that is not in the manifest', async () => {
    render(
      <SettingsStudio
        preview={{ enabled: true, settings: { global_heading_weight: '650' }, layout: [] }}
      />
    );
    const fab = await screen.findByRole('button', { name: 'فتح لوحة إعدادات الثيم' });
    fireEvent.click(fab);
    const weight = (await screen.findByLabelText('سُمك العناوين')) as HTMLSelectElement;

    /* The unknown value keeps its own entry and stays selected… */
    expect(weight.value).toBe('650');
    expect(Array.from(weight.options).map((option) => option.value)).toContain('650');

    /* …and simply opening the panel does not save a corrected value over it.
       (The whole state is posted on any change, so the check is that no
       payload carries a *different* weight.) */
    await new Promise((resolve) => setTimeout(resolve, 400));
    const rewrites = posted.filter((entry) => {
      const settings =
        (entry.body as { state?: { settings?: Record<string, unknown> } })?.state?.settings ?? {};
      return (
        Object.prototype.hasOwnProperty.call(settings, 'global_heading_weight') &&
        settings.global_heading_weight !== '650'
      );
    });
    expect(rewrites).toEqual([]);
  });
});
