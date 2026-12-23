import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('a versão é a mesma no pacote, no cache e no menu', () => {
  const v = JSON.parse(ler('package.json')).version;
  assert.ok(ler('sw.js').includes(`'lumen-${v}'`));
  assert.ok(ler('index.html').includes(`Versão ${v.replace(/\.0$/, '')}<`));
});
