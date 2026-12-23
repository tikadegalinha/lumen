import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validarPacote, novoPersonagem, calcularFicha } from '../js/pack.js';
import { rolar } from '../js/dice.js';

const exemplo = JSON.parse(readFileSync(new URL('../packs/exemplo-d20.json', import.meta.url)));

test('pacote de exemplo é válido', () => {
  const r = validarPacote(exemplo);
  assert.deepEqual(r.erros, []);
  assert.ok(r.ok);
});

test('ficha calcula as fórmulas em ordem', () => {
  const p = novoPersonagem(exemplo, 'Teste');
  p.valores.agilidade = 14; p.valores.vigor = 16; p.valores.nivel = 3; p.valores.escudo = true;
  const v = calcularFicha(exemplo, p);
  assert.equal(v.mod_agilidade, 2);
  assert.equal(v.defesa, 14);
  assert.equal(v.vida_max, 8 + 3 + 2 * 8);
});

test('personagem novo começa com recursos cheios', () => {
  const p = novoPersonagem(exemplo);
  assert.equal(p.recursos.vida, 8);
  assert.equal(p.recursos.foco, 2);
});

test('acusa erros comuns', () => {
  const ruim = {
    id: 'X', nome: 'Ruim', versao: '1',
    ficha: {
      atributos: [{ id: 'a', nome: 'A' }, { id: 'a', nome: 'A de novo' }],
      campos: [
        { id: 'b', nome: 'B', formula: 'c + 1' },
        { id: 'c', nome: 'C', formula: 'b + 1' },
        { id: 'd', nome: 'D', formula: 'zzz' },
        { id: 'e', nome: 'E', formula: '1d6' }
      ]
    }
  };
  const r = validarPacote(ruim);
  assert.equal(r.ok, false);
  const t = r.erros.join('\n');
  assert.match(t, /"id" só pode/);
  assert.match(t, /repetido/);
  assert.match(t, /círculo/);
  assert.match(t, /"zzz" não existe/);
  assert.match(t, /não pode rolar dados/);
});

for (const arq of ['dnd5e-srd', 'fate-core', 'cairn', 'ironsworn', 'forged-dark', 'orc-3acoes', 'd100-orc']) {
  test(`pacote ${arq} é válido e calcula a ficha`, () => {
    const p = JSON.parse(readFileSync(new URL(`../packs/${arq}.json`, import.meta.url)));
    assert.deepEqual(validarPacote(p).erros, []);
    const c = novoPersonagem(p, 'X');
    const v = calcularFicha(p, c);
    assert.ok(Object.values(v).every(x => x === undefined || typeof x !== 'number' || Number.isFinite(x)));
  });
}

test('tutorial da ficha: passos precisam de texto e de uma seção que exista', () => {
  const p = structuredClone(exemplo);
  p.ficha.secoes = [{ titulo: 'Atributos', itens: [] }];
  p.ficha.tutorial = [{ secao: 'Atributos', texto: 'Distribua os pontos.' }];
  assert.deepEqual(validarPacote(p).avisos.filter(a => a.includes('tutorial')), []);
  p.ficha.tutorial.push({ secao: 'Não existe', texto: 'x' });
  assert.ok(validarPacote(p).avisos.some(a => a.includes('Não existe')));
  p.ficha.tutorial.push({ secao: 'Atributos' });
  assert.ok(validarPacote(p).erros.some(e => e.includes('precisa de "texto"')));
});

const dnd = JSON.parse(readFileSync(new URL('../packs/dnd5e-srd.json', import.meta.url)));

test('recurso com "inicial" não começa cheio', () => {
  const p = novoPersonagem(dnd);
  assert.equal(p.recursos.vida_temp, 0);
  assert.equal(p.recursos.vida, calcularFicha(dnd, p).vida_max);
  const ruim = structuredClone(exemplo);
  ruim.ficha.campos.find(c => c.tipo === 'recurso').inicial = 'zero';
  assert.ok(validarPacote(ruim).erros.some(e => e.includes('inicial')));
});

test('manual de D&D: completo, sem repetidos e com dados que rolam', () => {
  const { itens, magias, monstros } = dnd.compendio;
  assert.equal(magias.length, 339);
  assert.equal(monstros.length, 331);
  assert.ok(itens.length > 250);
  const campos = new Set([...dnd.ficha.atributos, ...dnd.ficha.campos].map(c => c.id));
  for (const lista of [itens, magias, monstros]) {
    assert.equal(new Set(lista.map(i => i.id)).size, lista.length);
    assert.equal(new Set(lista.map(i => i.nome)).size, lista.length);
    for (const i of lista) {
      for (const k of ['dano', 'cura', 'ataque']) if (i[k]) assert.doesNotThrow(() => rolar(i[k]), `${i.nome}: ${k} ${i[k]}`);
      for (const op of Object.values(i.aplicar || {})) for (const k of Object.keys(op)) assert.ok(campos.has(k.replace(/^(<<|\+)/, '')), `${i.nome}: ${k}`);
    }
  }
});

test('manual de D&D está em português', () => {
  const ingles = /\b(the|and|with|target|creature|damage|saving|throw|failure|within|until)\b/i;
  for (const i of Object.values(dnd.compendio).flat()) {
    const texto = i.texto.replace(/Em inglês: .*$/, '');
    assert.doesNotMatch(texto, ingles, i.nome);
    assert.match(i.texto, /Em inglês: .+\.$/, i.nome);
  }
});
