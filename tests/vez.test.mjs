import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { daVez, vezMinha } = await import('../js/vez.js');

test('a chave da vez muda a cada vez e a cada rodada, e some sem combate', () => {
  const c = { ativo: true, rodada: 1, vez: 0, parts: [{ id: 'a' }, { id: 'b' }] };
  const chaves = [c, { ...c, vez: 1 }, { ...c, rodada: 2 }].map(x => daVez(x).chave);
  assert.equal(new Set(chaves).size, 3);
  assert.equal(daVez({ ...c, ativo: false }), null);
  assert.equal(daVez({ ...c, parts: [] }), null);
  assert.equal(daVez(undefined), null);
});

test('de quem é a vez: dono do token, dono da ficha ou o mestre', () => {
  const tokens = [{ id: 't1', cid: 'nina' }, { id: 't2', dono: 'bia' }, { id: 'rato' }, { id: 't3', dono: 'mestra' }];
  const personagens = [{ id: 'nina', dono: 'bia' }];
  const de = (tid, eu, mestre = false) => vezMinha({ id: 'p', tid }, { tokens, personagens, eu, mestre });
  assert.deepEqual(['t1', 't2', 'rato', 't3'].map(t => de(t, 'bia')), [true, true, false, false]);
  assert.deepEqual(['t1', 't2', 'rato', 't3'].map(t => de(t, 'caio')), [false, false, false, false]);
  assert.deepEqual(['t1', 't2', 'rato', 't3'].map(t => de(t, 'mestra', true)), [false, false, true, true]);
  assert.equal(de(null, 'mestra', true), false); // escondido, para quem não pode saber
});
