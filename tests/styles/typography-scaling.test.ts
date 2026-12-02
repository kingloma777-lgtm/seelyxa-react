// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const themeRoot = fileURLToPath(new URL('../../', import.meta.url));
const stylesRoot = path.join(themeRoot, 'app', 'styles');

function scssFiles(): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'vendor') walk(full);
      } else if (entry.name.endsWith('.scss')) {
        found.push(full);
      }
    }
  };
  walk(stylesRoot);
  return found;
}

/** Strip line and block comments so prose can still mention old literals. */
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

const RELATIVE = /(^|[^r])em\b|%|ch\b|ex\b|lh\b|rlh\b/;
const KEYWORDS = /^(inherit|initial|unset|normal|none|auto)$/i;

describe('global type and line scales reach every literal size', () => {
  const declarations = scssFiles().flatMap((file) => {
    const source = withoutComments(fs.readFileSync(file, 'utf8'));
    return source.split('\n').flatMap((line, index) => {
      const match = /^\s*(font-size|line-height)\s*:\s*(.+?);?\s*$/.exec(line);
      if (!match) return [];
      return [{ file: path.relative(themeRoot, file), line: index + 1, prop: match[1], value: match[2].trim() }];
    });
  });

  it('has meaningful coverage instead of passing on an empty tree', () => {
    expect(declarations.filter((d) => d.prop === 'font-size').length).toBeGreaterThan(300);
    expect(declarations.filter((d) => d.prop === 'line-height').length).toBeGreaterThan(150);
  });

  it('routes every absolute size through the matching scale', () => {
    const failures = declarations.filter(({ value, prop }) => {
      if (KEYWORDS.test(value) || RELATIVE.test(value)) return false;
      const scale = prop === 'font-size' ? '--type-scale' : '--line-scale';
      if (value.includes(scale)) return false;
      /* A custom property can be scaled at its definition (`--fs-*`, `--lh-*`),
         so wrapping it here again would apply the multiplier twice. */
      if (value.includes('var(')) return false;
      return true;
    });
    expect(failures).toEqual([]);
  });

  it('keeps the two hooks declared with neutral defaults', () => {
    const tokens = fs.readFileSync(path.join(stylesRoot, '01-settings', 'tokens.scss'), 'utf8');
    expect(tokens).toContain('--type-scale: 1;');
    expect(tokens).toContain('--line-scale: 1;');
  });
});
