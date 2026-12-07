import { test } from 'node:test';
import assert from 'node:assert/strict';
import { casasVisiveis, casasDaArea, paredesDe, paredeEntre, cobertura } from '../js/visao.js';

const cfg = { cols: 10, rows: 5 };
const parede = paredesDe([{ t: 'parede', p: [5, 0, 5, 5] }]);

test('parede bloqueia a visão', () => {
  const v = casasVisiveis(cfg, [{ x: 1, y: 2, tam: 1 }], parede);
  assert.equal(v[2 * 10 + 3], 1);
  assert.equal(v[2 * 10 + 7], 0);
});
test('porta aberta deixa ver, fechada bloqueia', () => {
  const aberta = paredesDe([{ t: 'porta', p: [5, 0, 5, 5], ab: true }]);
  assert.equal(aberta.length, 0);
  assert.equal(paredesDe([{ t: 'porta', p: [5, 0, 5, 5] }]).length, 1);
});
test('no escuro só vê até o raio, e a luz ilumina', () => {
  const v = casasVisiveis(cfg, [{ x: 0, y: 2, tam: 1 }], [], 2);
  assert.equal(v[2 * 10 + 2], 1);
  assert.equal(v[2 * 10 + 6], 0);
  const comLuz = casasVisiveis(cfg, [{ x: 0, y: 2, tam: 1 }], [], 2, [{ x: 7, y: 2, tam: 1, r: 1 }]);
  assert.equal(comLuz[2 * 10 + 7], 1);
  assert.equal(comLuz[2 * 10 + 6], 1);
});
test('parede entre casas', () => {
  assert.equal(paredeEntre(1, 2, 8, 2, parede), true);
  assert.equal(paredeEntre(1, 2, 3, 2, parede), false);
});
test('áreas', () => {
  assert.equal(casasDaArea({ forma: 'circulo', x0: 5, y0: 2, x1: 6, y1: 2 }, cfg).set.size, 5);
  assert.equal(casasDaArea({ forma: 'quadrado', x0: 5, y0: 2, x1: 6, y1: 3 }, cfg).set.size, 9);
  const linha = casasDaArea({ forma: 'linha', x0: 0, y0: 0, x1: 4, y1: 0 }, cfg).set;
  assert.deepEqual([...linha].sort(), ['1,0', '2,0', '3,0', '4,0']);
  assert.ok(casasDaArea({ forma: 'cone', x0: 0, y0: 2, x1: 3, y1: 2 }, cfg).set.has('3,2'));
});
test('cobertura', () => {
  assert.equal(cobertura({ x: 1, y: 2 }, { x: 8, y: 2 }, parede), 'total');
  assert.equal(cobertura({ x: 1, y: 2 }, { x: 3, y: 2 }, parede), 'nenhuma');
});
