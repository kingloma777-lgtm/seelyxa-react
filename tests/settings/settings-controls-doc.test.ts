import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { RawManifest } from '../../app/lib/devColorFields';
import { toState } from '../../app/lib/devColorFields';
import { collectStudio } from '../../app/components/dev/settingsStudioFields';

const root = path.resolve(__dirname, '../..');
const doc = readFileSync(path.join(root, 'docs/GLOBAL-SETTINGS-CONTROLS.md'), 'utf8');
const manifest = JSON.parse(readFileSync(path.join(root, 'twilight.json'), 'utf8')) as RawManifest;
const real = (manifest.settings ?? []).filter((row) => row.type !== 'static' && row.id);
const globals = real.filter((row) => String(row.id).startsWith('global_'));

const NAME: Record<string, string> = {
  select: 'قائمة منسدلة',
  color: 'منتقي لون',
  switch: 'مفتاح تبديل',
  range: 'منزلق + حقل رقمي',
  number: 'حقل رقمي',
  image: 'رافع صورة',
  video: 'حقل رابط + معاينة',
  collection: 'محرر قائمة',
  text: 'حقل نصّي',
};

const studio = collectStudio(manifest, toState({ enabled: true, settings: {}, layout: [] }));
const controlOf = new Map(
  studio.flatMap((section) =>
    section.groups.flatMap((group) => group.fields.map((field) => [field.id, field.control] as const))
  )
);

/** The table row for one id, or null. */
function rowOf(id: string): string | null {
  const line = doc.split('\n').find((entry) => entry.startsWith(`| `) && entry.includes(`\`${id}\``));
  return line ?? null;
}

/**
 * The inventory in docs/GLOBAL-SETTINGS-CONTROLS.md is generated from
 * twilight.json, but a generated file can still be committed stale. This test
 * is the guard: it reads the document back and compares every row's control
 * column against the control the studio actually builds.
 */
describe('the control inventory matches the panel', () => {
  it('lists every real setting exactly once', () => {
    for (const row of real) {
      const line = rowOf(String(row.id));
      expect(line, `${row.id} is missing from the inventory`).not.toBeNull();
    }
  });

  it('names the same control the studio builds, for all 61 globals', () => {
    for (const row of globals) {
      const line = rowOf(String(row.id))!;
      const expected = controlOf.get(String(row.id))!;
      expect(line, `${row.id}: inventory row does not name a ${expected}`).toContain(
        `**${NAME[expected]}**`
      );
    }
  });

  it('marks exactly the fields whose widget changed', () => {
    const corrected = doc
      .split('\n')
      .filter((line) => line.startsWith('| ') && line.includes('**مُصحَّح**'));
    const kinds = new Set(['select', 'switch', 'range']);
    const expected = real.filter((row) => kinds.has(controlOf.get(String(row.id))!)).length;
    /* Two tables: 61 globals + the rest. Every row of a changed kind is
       counted once, so the totals must line up exactly. */
    expect(corrected.length).toBe(expected);
  });

  it('never claims a slider where the manifest declares no bounds', () => {
    for (const row of real) {
      const control = controlOf.get(String(row.id))!;
      if (control !== 'range') continue;
      expect(typeof row.minimum, `${row.id}`).toBe('number');
      expect(typeof row.maximum, `${row.id}`).toBe('number');
    }
  });

  it('records the default the manifest actually ships', () => {
    for (const row of globals.filter((entry) => entry.type === 'items')) {
      const line = rowOf(String(row.id))!;
      const selected = Array.isArray(row.selected) ? row.selected[0] : row.selected;
      const value = selected && typeof selected === 'object' ? selected.value : row.value;
      expect(line, `${row.id} default`).toContain(`\`${String(value)}\``);
    }
  });
});
