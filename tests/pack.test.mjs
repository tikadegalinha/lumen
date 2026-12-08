import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validarPacote, novoPersonagem, calcularFicha } from '../js/pack.js';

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
