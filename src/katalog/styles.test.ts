import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// The console's two stylesheets stand on the design system's tokens: its
// state colours and faces, its spacing steps, and type sizes in rem.

const tokens = readFileSync('node_modules/@nalet/design-system/dist/tokens.css', 'utf8');
const sheets = ['src/katalog/katalog.css', 'src/shell.css'].map((file) => ({
  file,
  // the rules alone, each comment's lines kept empty so a line has its number
  css: readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, '')),
}));

const namesDefined = (css: string) => Array.from(css.matchAll(/(--[\w-]+)\s*:/g), (m) => m[1]);

/** Each declaration of a stylesheet, with where it stands. */
const declarations = (file: string, css: string) =>
  Array.from(css.matchAll(/([\w-]+)\s*:\s*([^;{}]+)(?=;|\})/g), (m) => ({
    at: `${file}:${css.slice(0, m.index).split('\n').length} ${m[1]}: ${m[2].trim()}`,
    property: m[1],
    value: m[2].trim(),
  }));

const all = sheets.flatMap((s) => declarations(s.file, s.css));

test('every variable a stylesheet reads is one the design system or the sheet defines', () => {
  const defined = new Set([...namesDefined(tokens), ...sheets.flatMap((s) => namesDefined(s.css))]);
  const unknown = all.filter((d) => Array.from(d.value.matchAll(/var\(\s*(--[\w-]+)/g)).some((m) => !defined.has(m[1])));
  assert.deepEqual(unknown.map((d) => d.at), []);
});

test('a colour is a token of a surface, a text or a state: none written out, none of the raw palette', () => {
  const raw = all.filter((d) => /#[0-9a-f]{3,8}\b|\b(rgb|hsl)a?\(|var\(\s*--signal-/i.test(d.value));
  assert.deepEqual(raw.map((d) => d.at), []);
});

test('a gap, a padding and a margin are steps of the spacing scale; 3px or less is a line', () => {
  const off = all
    .filter((d) => /^((row-|column-)?gap|(padding|margin)(-[\w-]+)?)$/.test(d.property))
    .filter((d) =>
      Array.from(d.value.replace(/var\([^)]*\)/g, '').matchAll(/(-?\d*\.?\d+)(px|rem|em)\b/g)).some(
        ([, n, unit]) => Number(n) !== 0 && !(unit === 'px' && Math.abs(Number(n)) <= 3),
      ),
    );
  assert.deepEqual(off.map((d) => d.at), []);
});

test('a type size is in rem or a token of the design system', () => {
  const off = all.filter((d) => d.property === 'font-size' && !/^(-?\d*\.?\d+rem|var\(--[\w-]+\)|inherit)$/.test(d.value));
  assert.deepEqual(off.map((d) => d.at), []);
  const shorthand = all.filter((d) => d.property === 'font' && /\d(px|em|pt)\b/.test(d.value));
  assert.deepEqual(shorthand.map((d) => d.at), []);
});
