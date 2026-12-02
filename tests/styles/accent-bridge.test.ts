// @vitest-environment node
/**
 * The accent bridge.
 *
 * `global_accent_mode` + `global_accent_color` are supposed to recolour the
 * storefront. They write ONE custom property, `--gs-accent`, on `<html>` — and
 * before this contract existed only 7 of 88 accent consumers read it. A control
 * that recolours the header and the product card but leaves the cart drawer,
 * the account pages and the filters on the old colour is not "almost working";
 * it is a broken control that no type error and no screenshot catches, because
 * every individual file looks correct.
 *
 * So the accent is re-pointed exactly ONCE, on a token of its own:
 *
 *     --color-accent: var(--gs-accent, var(--color-primary))
 *
 * and every painted consumer reads `--color-accent`. These tests pin that
 * arrangement from four directions:
 *
 *  1. the bridge exists, and its fallback is the engine token (so an untouched
 *     panel computes exactly what it computed before);
 *  2. no component reads `--gs-accent` directly — one bridge, not seven;
 *  3. no painted consumer still reads the raw `--color-primary`;
 *  4. `-reverse` / `-dark` are NOT bridged: they are the ink drawn ON a primary
 *     fill and a shade of it, and inventing either for an arbitrary merchant
 *     colour is a legibility decision this system must not make silently.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import * as sass from 'sass';
import postcss, { type Root } from 'postcss';

const themeRoot = fileURLToPath(new URL('../../', import.meta.url));
const stylesRoot = path.join(themeRoot, 'app/styles');

/** Compile one partial with plain Sass — no Tailwind needed for these rules. */
function compile(file: string): Root {
  const { css } = sass.compile(`${stylesRoot}/${file}`);
  return postcss.parse(css);
}

function declarations(root: Root, selector: string): Record<string, string> {
  const decls: Record<string, string> = {};
  root.walkRules((rule) => {
    if (!rule.selectors.includes(selector)) return;
    rule.walkDecls((decl) => {
      decls[decl.prop] = decl.value;
    });
  });
  return decls;
}

/**
 * The files that DEFINE the palette and the bridge. They are allowed to name
 * `--color-primary`; every other file must go through `--color-accent`.
 */
const PALETTE_OWNERS = new Set(['app/styles/01-settings/global.scss']);

function scssFiles(
  dir = stylesRoot,
  out: Array<{ file: string; text: string }> = []
): Array<{ file: string; text: string }> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'vendor') continue;
      scssFiles(full, out);
    } else if (entry.name.endsWith('.scss')) {
      out.push({
        file: path.relative(themeRoot, full).replace(/\\/g, '/'),
        text: fs.readFileSync(full, 'utf8'),
      });
    }
  }
  return out;
}

/** Comments carry prose about these tokens; only real declarations matter. */
const code = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('the accent has exactly one bridge', () => {
  it('declares `--color-accent` on :root, falling back to the engine colour', () => {
    const root = declarations(compile('01-settings/global.scss'), ':root');

    // merchant accent → Salla's dashboard colour. The order is the whole
    // compatibility guarantee: with no `--gs-accent` in the document, `var()`
    // returns the next argument, so an untouched panel is byte-identical.
    expect(root['--color-accent']).toBe('var(--gs-accent, var(--color-primary))');
  });

  it('does not try to re-point `--color-primary` itself', () => {
    const text = code(fs.readFileSync(path.join(stylesRoot, '01-settings/global.scss'), 'utf8'));

    // The engine writes `--color-primary` INLINE on <html>. An inline
    // declaration out-ranks every `:root` rule, so `--color-primary: var(...)`
    // here would be silently dead — a bridge that looks wired and is not.
    expect(text).not.toMatch(/^\s*--color-primary\s*:/m);
  });
});

describe('no consumer bypasses the bridge', () => {
  it('no component file reads `--gs-accent` directly', () => {
    const offenders = scssFiles()
      .filter(({ file, text }) => {
        if (file.includes('/01-settings/')) return false;
        return /var\(\s*--gs-accent/.test(code(text));
      })
      .map(({ file }) => file);

    // Seven direct reads were the original bug: each one pinned its own
    // fallback chain, so the accent only reached the files that happened to be
    // updated. One bridge means one place to change and one place to test.
    expect(offenders).toEqual([]);
  });

  it('no painted consumer reads the raw `--color-primary`', () => {
    const offenders: string[] = [];

    for (const { file, text } of scssFiles()) {
      if (PALETTE_OWNERS.has(file)) continue;
      const body = code(text);

      // `-reverse` (ink ON a primary fill) and `-dark` (a shade of primary) are
      // deliberately out of scope — see the header note. Match the bare token
      // and its `, fallback` form only.
      const bare = /var\(\s*--color-primary\s*[,)]/g;
      if (bare.test(body)) offenders.push(file);
    }

    expect(offenders).toEqual([]);
  });

  it('keeps `-reverse` on the engine colour, not on the accent', () => {
    // A merchant can pick a pale accent; the engine's `--color-primary-reverse`
    // is a deliberate contrast pair. Bridging it would put white text on a
    // cream accent button and nothing would flag it.
    const offenders = scssFiles()
      .filter(({ file, text }) => {
        if (PALETTE_OWNERS.has(file)) return false;
        return /var\(\s*--color-accent-reverse/.test(code(text));
      })
      .map(({ file }) => file);

    expect(offenders).toEqual([]);
  });
});
