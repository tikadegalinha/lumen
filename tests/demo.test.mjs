import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { estado } from '../js/store.js';
import { montarDemo, entrarDemo, sairDemo } from '../js/demo.js';
import { abaVisivel, ABAS_ESSENCIAIS } from '../js/comeco.js';
import { calcularFicha } from '../js/pack.js';

const raiz = new URL('../', import.meta.url);
const pacote = JSON.parse(readFileSync(new URL('packs/exemplo-d20.json', raiz)));

test('demonstração: imagens existem, tokens cabem no mapa e não se sobrepõem', () => {
  const { mesa, personagens } = montarDemo(pacote);
  const casas = new Set();
  assert.ok(existsSync(new URL(mesa.fundo, raiz)));
  for (const t of mesa.tokens) {
    assert.ok(existsSync(new URL(t.img, raiz)), t.img);
    assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.tam <= mesa.cols && t.y + t.tam <= mesa.rows, t.nome);
    for (let x = t.x; x < t.x + t.tam; x++) for (let y = t.y; y < t.y + t.tam; y++) {
      assert.ok(!casas.has(`${x},${y}`), `${t.nome} em cima de outro`);
      casas.add(`${x},${y}`);
    }
    if (t.cid) assert.ok(personagens.some(p => p.id === t.cid));
  }
});

test('demonstração: heróis só usam campos da ficha e começam com a vida cheia', () => {
  const ids = new Set(pacote.ficha.atributos.map(a => a.id));
  for (const p of montarDemo(pacote).personagens) {
    for (const k of Object.keys(p.valores)) assert.ok(ids.has(k), k);
    assert.equal(p.recursos.vida, calcularFicha(pacote, p).vida_max);
  }
});

test('sair da demonstração devolve a mesa de antes e mantém o que a pessoa criou', () => {
  const mesa = { cols: 10, rows: 10, tokens: [{ id: 'meu' }], des: [] };
  Object.assign(estado, { mesa, chat: [{ id: 'm1' }], combate: { ativo: true, parts: [] }, pacoteAtivo: 'cairn', personagens: [{ id: 'antigo' }] });
  entrarDemo(pacote);
  assert.equal(estado.pacoteAtivo, 'exemplo-d20');
  entrarDemo(pacote); // recomeçar não pode perder o que estava guardado
  assert.equal(estado.personagens.filter(p => p.demo).length, 3);
  estado.personagens.push({ id: 'novo' });
  assert.equal(sairDemo(), true);
  assert.equal(estado.mesa, mesa);
  assert.equal(estado.chat[0].id, 'm1');
  assert.equal(estado.combate.ativo, true);
  assert.equal(estado.pacoteAtivo, 'cairn');
  assert.deepEqual(estado.personagens.map(p => p.id), ['antigo', 'novo']);
  assert.equal(estado.demo, undefined);
  assert.equal(sairDemo(), false);
});

test('abas: quem já usava vê todas; quem é novo vê as essenciais e as que já abriu', () => {
  const todas = ['chat', 'montar', 'combate', 'mestre', 'personagens', 'compendio', 'pacotes', 'online'];
  assert.ok(todas.every(a => abaVisivel(undefined, a)));
  assert.deepEqual(todas.filter(a => abaVisivel({ abas: [] }, a)), ABAS_ESSENCIAIS);
  assert.ok(abaVisivel({ abas: ['combate'] }, 'combate'));
});
