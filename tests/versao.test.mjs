import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('a versão é a mesma no pacote, no cache e no menu', () => {
  const v = JSON.parse(ler('package.json')).version;
  // correção pequena não muda o número que aparece, só o final do cache: lumen-1.6.0-2, -3...
  const cache = ler('sw.js').match(/const VERSAO = 'lumen-(\d+\.\d+\.\d+)(-\d+)?'/);
  assert.equal(cache?.[1], v);
  assert.ok(ler('index.html').includes(`Versão ${v.replace(/\.0$/, '')}<`));
});
