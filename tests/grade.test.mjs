import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanciaCasas, textoDistancia } from '../js/grade.js';

test('diagonal valendo 1', () => {
  assert.equal(distanciaCasas(3, 3), 3);
  assert.equal(distanciaCasas(-4, 1), 4);
});
test('diagonal 1-2-1', () => {
  assert.equal(distanciaCasas(1, 1, '1-2-1'), 1);
  assert.equal(distanciaCasas(2, 2, '1-2-1'), 3);
  assert.equal(distanciaCasas(4, 2, '1-2-1'), 5);
});
test('euclidiana', () => {
  assert.equal(distanciaCasas(3, 4, 'euclidiana'), 5);
});
test('texto com unidade', () => {
  assert.equal(textoDistancia(4, { tamanho: 1.5, unidade: 'm' }), '6 m (4 casas)');
  assert.equal(textoDistancia(1, {}), '1 casa');
});
