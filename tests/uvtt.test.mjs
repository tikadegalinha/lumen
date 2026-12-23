import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerMapaVtt, desenhosDoVtt, simplificar, MAX_PAREDES } from '../js/uvtt.js';
import { casasVisiveis, paredesDe, luzesDe } from '../js/visao.js';

const P = (x, y) => ({ x, y });
const arquivo = (mais = {}, res = {}) => JSON.stringify({
  format: 0.3, resolution: { map_origin: P(2, 1), map_size: P(10, 6), pixels_per_grid: 70, ...res },
  line_of_sight: [[P(7, 1), P(7, 3)], [P(7, 4), P(7, 7)]],
  objects_line_of_sight: [[P(3, 2), P(4, 2), P(4, 3)]],
  portals: [{ position: P(7, 3.5), bounds: [P(7, 3), P(7, 4)], rotation: 1.57, closed: true, freestanding: false }],
  environment: { baked_lighting: false, ambient_light: 'ff202020' },
  lights: [{ position: P(10, 3.5), range: 2, intensity: 1, color: 'ffeccd8b', shadows: true }],
  image: 'iVBORw0KGgo=', ...mais,
});

test('lê tamanho, paredes, portas e luzes, descontando a origem', () => {
  const m = lerMapaVtt('\uFEFF' + arquivo());
  assert.deepEqual([m.cols, m.rows, m.imagem, m.escuro], [10, 6, 'iVBORw0KGgo=', true]);
  assert.deepEqual(m.paredes, [[5, 0, 5, 2], [5, 3, 5, 6]]);
  assert.deepEqual(m.objetos, [[1, 1, 2, 1], [2, 1, 2, 2]]);
  assert.deepEqual(m.portas, [{ p: [5, 2, 5, 3], ab: false }]);
  assert.deepEqual(m.luzes, [{ p: [8, 2.5], r: 2, cor: '#eccd8b' }]);
});

test('no mapa: porta fechada esconde a outra sala, aberta mostra só o que está iluminado', () => {
  const des = desenhosDoVtt(lerMapaVtt(arquivo()), { objetos: false }), cfg = { cols: 10, rows: 6 };
  const ve = () => casasVisiveis(cfg, [{ x: 3, y: 2, tam: 1 }], paredesDe(des), 1, luzesDe(des));
  assert.equal(ve()[2 * 10 + 7], 0);
  des.find(d => d.t === 'porta').ab = true;
  assert.equal(ve()[2 * 10 + 7], 1);
  assert.equal(ve()[2 * 10 + 5], 0); // longe da luz e do herói
});

test('janela entra como porta aberta e objetos podem ficar de fora', () => {
  const m = lerMapaVtt(arquivo({ portals: [{ bounds: [P(7, 3), P(7, 4)], closed: false }] }));
  assert.equal(desenhosDoVtt(m).find(d => d.t === 'porta').ab, true);
  assert.equal(desenhosDoVtt(m).length - desenhosDoVtt(m, { objetos: false }).length, 2);
});

test('arquivo errado, grande demais ou com partes estragadas', () => {
  for (const t of ['', 'oi', 'null', '[]', '{"mesa":1}', arquivo({}, { map_size: P(0, 5) })]) assert.throws(() => lerMapaVtt(t), /não é um mapa/);
  assert.throws(() => lerMapaVtt(arquivo({}, { map_size: P(150, 40) })), /150×40/);
  const m = lerMapaVtt(arquivo({ line_of_sight: [null, [P(3, 3)], [P('a', 1), P(3, 3)], [P(50, 50), P(60, 60)]], objects_line_of_sight: undefined, portals: [{}, null], lights: [{ position: P(4, 4) }], image: 5 }));
  assert.deepEqual([m.paredes, m.objetos, m.portas, m.luzes, m.imagem], [[], [], [], [], '']);
});

test('paredes demais são simplificadas sem abrir as pontas', () => {
  const circulo = (cx, cy, r, n) => Array.from({ length: n + 1 }, (_, i) => P(cx + r * Math.cos(i / n * 2 * Math.PI), cy + r * Math.sin(i / n * 2 * Math.PI)));
  const m = lerMapaVtt(arquivo({ line_of_sight: Array.from({ length: 80 }, (_, i) => circulo(3 + i % 8, 2 + i % 5 + i / 1000, 0.4, 500)) }));
  assert.ok(m.paredes.length <= MAX_PAREDES && m.paredes.length > 80 * 4 && !m.reduzido);
  assert.deepEqual(simplificar([[0, 0], [1, 0.001], [2, 0]], 0.02), [[0, 0], [2, 0]]);
});
