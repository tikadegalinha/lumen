import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atalhosDe, problemaNoAtalho, htmlAtalhos, MAX_ATALHOS } from '../js/atalhos.js';

const VARS = { forca: 3, vigor: 0 };

test('atalho certo passa; o errado é explicado', () => {
  assert.equal(problemaNoAtalho({ nome: 'Golpe', formula: '1d20+{forca}', dano: '1d8+forca' }, VARS), '');
  assert.equal(problemaNoAtalho({ nome: 'Dano que usa o ataque', formula: '2d6', dano: 'ataque_maior + 5' }, VARS), '');
  assert.match(problemaNoAtalho({ nome: '', formula: '1d20' }, VARS), /nome/);
  assert.match(problemaNoAtalho({ nome: 'x', formula: '' }, VARS), /rolagem/);
  assert.match(problemaNoAtalho({ nome: 'x', formula: '1d20+{magia}' }, VARS), /"magia" na ficha/);
  assert.match(problemaNoAtalho({ nome: 'x', formula: '1d20+{forca}' }), /Escolha um personagem/);
  assert.match(problemaNoAtalho({ nome: 'x', formula: '1d20', dano: '1d8+' }, VARS), /o dano/);
  assert.match(problemaNoAtalho({ nome: 'x', formula: '1d6 + foo(2)' }, VARS), /Função desconhecida/);
});

test('atalhos estragados ou demais não quebram a tela', () => {
  assert.deepEqual(atalhosDe(null), []);
  assert.deepEqual(atalhosDe({ atalhos: 'x' }), []);
  const bom = { id: 'a', nome: 'A', formula: '1d6' };
  assert.deepEqual(atalhosDe({ atalhos: [null, 3, { id: 'b' }, { ...bom, formula: {} }, bom] }), [bom]);
  assert.equal(atalhosDe({ atalhos: Array(100).fill(bom) }).length, MAX_ATALHOS);
});

test('o nome do atalho nunca vira HTML', () => {
  assert.doesNotMatch(htmlAtalhos([{ id: '"><img>', nome: '<b>x</b>', formula: '"1d6' }]), /<b>|<img>/);
});
