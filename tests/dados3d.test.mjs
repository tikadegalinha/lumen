import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rolar } from '../js/dice.js';
import { MAX_NA_MESA, codificar, decodificar, solido, pecas, lidoEm, montarJogada, instante, lugares } from '../js/dados3d.js';

const seq = (...vals) => { let i = 0; return () => vals[i++ % vals.length]; };
const naMesa = (texto, rng, dano) => decodificar(codificar(rolar(texto, {}, rng).rolagens, dano && rolar(dano, {}, rng).rolagens));
// o que se lê nos dados parados em cima da mesa
const lidos = (r) => montarJogada('id', r.dados).pecas.map(p => p.nomes[lidoEm(p.lados, instante(p, 1e9).M)]);

test('os sólidos têm as faces certas, e as opostas somam sempre o mesmo', () => {
  for (const [n, cantos] of [[4, 3], [6, 4], [8, 3], [10, 4], [12, 5], [20, 3]]) {
    const s = solido(n);
    assert.equal(s.faces.length, n);
    assert.ok(s.faces.every(f => f.vs.length === cantos), `d${n}`);
    if (n > 4) s.faces.forEach((f, i) => { const o = s.faces[n - 1 - i]; assert.ok(f.n[0] * o.n[0] + f.n[1] * o.n[1] + f.n[2] * o.n[2] < -0.999, `d${n} face ${i}`); });
  }
});

test('cada face de cada dado para virada para cima com o número que o motor sorteou', () => {
  for (const n of [2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 20, 30, 1000]) {
    for (const v of new Set([1, 2, n, Math.ceil(n / 2), ...Array.from({ length: Math.min(n, 20) }, (_, i) => i + 1)])) {
      assert.deepEqual(lidos(naMesa(`1d${n}`, seq(v))), [String(v)], `d${n} = ${v}`);
    }
  }
});

test('d100 vira dezena e unidade; 100 é 00 e 0', () => {
  assert.deepEqual(lidos(naMesa('d%', seq(73))), ['70', '3']);
  assert.deepEqual(lidos(naMesa('1d100', seq(100))), ['00', '0']);
  assert.deepEqual(lidos(naMesa('1d100', seq(7))), ['00', '7']);
});

test('FATE e faces personalizadas', () => {
  assert.deepEqual(lidos(naMesa('4dF', seq(3, 2, 1, 1))), ['+', '', '−', '−']);
  assert.deepEqual(lidos(naMesa('2d[0,0,1,1,2,3]', seq(6, 3))), ['3', '1']);
  assert.deepEqual(lidos(naMesa('1d[-5,2.5]', seq(2))), ['2,5']);
});

test('descartados, explosões, sucessos, falhas e dano levam a marca', () => {
  assert.deepEqual(naMesa('4d6kh3', seq(6, 1, 5, 3)).dados.map(d => d.fora), [false, true, false, false]);
  assert.deepEqual(naMesa('1d6!', seq(6, 2)).dados.map(d => d.explodiu), [false, true]);
  const p = naMesa('3d10>=7f1', seq(8, 1, 3)).dados;
  assert.deepEqual(p.map(d => [d.sucesso, d.falha]), [[true, false], [false, true], [false, false]]);
  assert.deepEqual(naMesa('1d20', seq(9, 4), '1d8').dados.map(d => [d.v, d.dano]), [[9, false], [4, true]]);
});

test('muitos dados: mostra até o limite e conta o resto; conta sem dado não rola', () => {
  const r = naMesa('50d6', seq(4));
  assert.equal(r.dados.length, MAX_NA_MESA); assert.equal(r.sobra, 50 - MAX_NA_MESA);
  assert.equal(codificar(rolar('2+3').rolagens), '');
});

test('mensagem estragada ou mal-intencionada não quebra a tela', () => {
  for (const x of [undefined, '', 'x', '{}', '{"g":[null]}', '{"g":[{"f":6}]}', '{"g":[{"f":"a","d":[[1,""]]}]}', '{"g":[{"f":1e9,"d":[[1,""]]}]}', '{"g":[{"f":6,"d":[["<b>",""]]}]}', '{"g":[]}']) assert.equal(decodificar(x), null, String(x));
  assert.equal(decodificar(JSON.stringify({ g: [{ f: 6, d: Array(5000).fill([1, '']) }] })).dados.length, MAX_NA_MESA);
});

test('a mesma mensagem rola igual em todos os aparelhos', () => {
  const r = naMesa('3d20', seq(3, 9, 17));
  assert.deepEqual(montarJogada('abc', r.dados), montarJogada('abc', r.dados));
  assert.notDeepEqual(montarJogada('abc', r.dados), montarJogada('abd', r.dados));
});

test('os dados chegam girando e param sem salto', () => {
  const [p] = montarJogada('abc', naMesa('1d20', seq(17)).dados).pecas;
  const quase = instante(p, p.inicio + p.dura - 1), fim = instante(p, p.inicio + p.dura);
  quase.M.flat().forEach((x, i) => assert.ok(Math.abs(x - fim.M.flat()[i]) < 0.02));
  assert.ok(quase.falta < 0.001 && quase.pulo < 0.001);
  assert.deepEqual(fim.M, p.final);
});

test('os dados parados cabem na tela e não se encostam', () => {
  for (const [w, h] of [[340, 260], [720, 420]]) for (let n = 1; n <= MAX_NA_MESA * 2; n++) {
    const { r, pos } = lugares(n, w, h);
    assert.ok(pos.every(([x, y]) => Math.abs(x) + r < w / 2 + 1 && Math.abs(y) + r < h / 2 + 1), `${n} em ${w}`);
    pos.forEach((a, i) => pos.slice(i + 1).forEach(b => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) >= 2.6 * r)));
  }
});

test('peças de um dado só usam sólidos que existem', () => {
  for (let n = 1; n <= 120; n++) for (const p of pecas({ faces: n, v: 1 })) { assert.equal(p.nomes.length, p.lados); assert.ok(solido(p.lados).faces[p.alvo]); }
});
