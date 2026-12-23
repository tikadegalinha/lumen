import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { lerSom, pontoDoLaco, comEfeito, ganho } = await import('../js/som.js');
const raiz = new URL('../', import.meta.url);
const catalogo = JSON.parse(readFileSync(new URL('sons/sons.json', raiz), 'utf8'));
const AGORA = 1_800_000_000_000;

test('todo som do catálogo tem arquivo, e os ids não se repetem', () => {
  const ids = Object.values(catalogo).flat().map(s => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) { const f = new URL(`sons/${id}.mp3`, raiz); assert.ok(existsSync(f) && statSync(f).size > 5000, id); }
  for (const s of [...catalogo.musicas, ...catalogo.ambientes]) assert.ok(s.dur > 10, s.id);
});

test('o que vem da nuvem é conferido antes de tocar', () => {
  const s = lerSom({ musica: '../../x', ambiente: 'chuva', vm: 900, va: 'alto', efeitos: [{ id: 'espada', k: 'a' }, { id: 'nada', k: 'b' }, null], em: AGORA }, catalogo, AGORA);
  assert.deepEqual([s.musica, s.ambiente, s.vm, s.va, s.efeitos], ['', 'chuva', 100, 60, [{ id: 'espada', k: 'a' }]]);
  assert.equal(lerSom(null, catalogo).musica, '');
});

test('música esquecida ligada não toca na sessão seguinte', () => {
  const s = { musica: 'taverna', em: AGORA };
  assert.equal(lerSom(s, catalogo, AGORA + 3600e3).musica, 'taverna');
  assert.equal(lerSom(s, catalogo, AGORA + 24 * 3600e3).musica, '');
});

test('quem entra no meio pega a música no ponto da mesa, mesmo com o relógio atrasado', () => {
  assert.equal(pontoDoLaco(AGORA, 50, AGORA + 120_000), 20);
  assert.equal(pontoDoLaco(AGORA, 50, AGORA - 5_000), 45);
});

test('só os últimos efeitos ficam guardados', () => {
  let e = []; for (let i = 0; i < 20; i++) e = comEfeito(e, 'espada', String(i));
  assert.equal(e.length, 6); assert.equal(e.at(-1).k, '19');
  assert.equal(ganho(0), 0); assert.equal(ganho(100), 1);
});
