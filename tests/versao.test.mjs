import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const ler = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('a versão é a mesma no pacote, no cache e no menu', () => {
  const v = JSON.parse(ler('package.json')).version;
  // correção pequena não muda o número que aparece, só o final do cache: lumen-1.6.0-2, -3...
  const cache = ler('sw.js').match(/const VERSAO = 'lumen-(\d+\.\d+\.\d+)(-\d+)?'/);
  assert.equal(cache?.[1], v);
  assert.ok(ler('index.html').includes(`Versão ${v.replace(/\.0$/, '')}<`));
  // o botão Atualizar compara este valor com o do sw.js publicado: se forem diferentes, ele avisa versão nova para sempre
  assert.equal(ler('index.html').match(/data-cache="([^"]+)"/)?.[1], ler('sw.js').match(/const VERSAO = '([^']+)'/)[1]);
});

test('sem internet, o app tem todos os arquivos: sw.js está inteiro e lista cada um que existe', () => {
  const sw = ler('sw.js');
  for (const ev of ['install', 'activate', 'fetch']) assert.ok(sw.includes(`addEventListener('${ev}'`), ev);
  new Function('self', 'caches', sw); // erro de sintaxe derruba o teste
  const lista = [...sw.match(/ARQUIVOS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  for (const f of readdirSync(new URL('../js', import.meta.url))) assert.ok(lista.includes(`js/${f}`), `js/${f} fora do cache`);
  for (const f of lista) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), `${f} não existe`);
});
