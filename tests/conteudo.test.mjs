// Conteúdo traduzido: números intactos, dados que rolam e nada em inglês sobrando.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rolar } from '../js/dice.js';

const ler = (id) => JSON.parse(readFileSync(new URL(`../packs/${id}.json`, import.meta.url)));
const ingles = /\b(the|and|of|with|versus|vs|feet|damage|saves?|status|spells|venom|breath|strike|curse|untyped)\b/i;

test('três ações: 490 criaturas em português, sem nomes repetidos e com dados que rolam', () => {
  const lista = ler('orc-3acoes').compendio.monstros;
  assert.equal(lista.length, 490);
  for (const k of ['id', 'nome']) assert.equal(new Set(lista.map(m => m[k])).size, 490, k);
  for (const m of lista) {
    const [corpo, fonte] = m.texto.split('\nFonte: ');
    assert.doesNotMatch(corpo, ingles, m.nome);
    // a licença ORC pede a fonte; o nome original mantém a busca em inglês
    assert.match(fonte, /ORC License[\s\S]*\nEm inglês: .+\.$/, m.nome);
    for (const k of ['ataque', 'dano']) if (m[k]) assert.doesNotThrow(() => rolar(m[k]), `${m.nome}: ${m[k]}`);
    assert.ok(corpo.includes(`CA ${m.defesa} · PV ${m.vida} `), m.nome);
  }
});

test('D&D: itens mágicos têm raridade e todo item vai para a ficha', () => {
  const { itens } = ler('dnd5e-srd').compendio;
  assert.ok(itens.length >= 470);
  for (const i of itens) {
    if (i.tipo === 'item mágico') assert.match(i.categoria, /^Mágico, (comum|incomum|raro|muito raro|lendário|artefato)/, i.nome);
    assert.ok(Object.keys(i.aplicar || {}).length, i.nome);
  }
});
