import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { novoPersonagem, calcularFicha, secoesDaFicha } from '../js/pack.js';
import { montarFichaPdf, formulaComValores, nomeDoArquivo } from '../js/fichapdf.js';
import { quebrar, larguraTexto } from '../js/pdf.js';

const PASTA = new URL('../packs/', import.meta.url);
const pacotes = readdirSync(PASTA).map(f => JSON.parse(readFileSync(new URL(f, PASTA), 'utf8')));

// lê de volta os textos do PDF (cada um está em hexadecimal, no alfabeto da Helvetica)
const textoDoPdf = (bytes) => {
  const cru = Buffer.from(bytes).toString('latin1');
  return [...cru.matchAll(/<([0-9a-f]*)> Tj/g)].map(m => new TextDecoder('windows-1252').decode(Buffer.from(m[1], 'hex'))).join('\n');
};

test('fórmulas saem com os números da ficha', () => {
  const v = { mod: 3, treino: 2, menos: -1, pontos: 2, lado: 8 };
  const casos = {
    '1d20 + mod + treino': '1d20 + 5', '1d20 + menos': '1d20 - 1', '1d20 + mod - 3': '1d20', '{pontos}d6kh1': '2d6kh1',
    '1d{lado} + 1d{lado} + mod': '1d8 + 1d8 + 3', 'if(treino > 1, 2d6, 1d6) + mod': '2d6 + 3', '10 - (1d6 + mod)': '-1d6 + 7',
    'ataque_maior + mod': 'maior dado do ataque + 3', '(1d6 + 1) * 2': '(1d6 + 1) × 2', '4dF + mod': '4dF + 3', 'floor(mod / 2)': '1', 'nada disso (': 'nada disso (',
  };
  for (const [f, esperado] of Object.entries(casos)) assert.equal(formulaComValores(f, v), esperado, f);
});

test('toda ficha mostra cada item uma vez só, em qualquer sistema', () => {
  for (const pac of pacotes) {
    const ids = secoesDaFicha(pac).flatMap(s => [...s.itens, ...s.recursos]);
    assert.equal(new Set(ids).size, ids.length, pac.id);
    const devem = [...pac.ficha.atributos, ...(pac.ficha.campos || []).filter(c => !c.oculto)].map(x => x.id);
    assert.deepEqual(devem.filter(id => !ids.includes(id)), [], pac.id);
  }
});

test('o PDF de cada sistema é válido e traz os nomes, os valores e a licença', () => {
  for (const pac of pacotes) {
    const p = novoPersonagem(pac, 'Açucena “Três Luas”');
    p.notas = 'Não esqueça: pão à noite.\n' + 'linha comprida '.repeat(700);
    p.atalhos = [{ id: 'a_1', nome: 'Golpe da manhã', formula: '1d20+5', dano: '1d8' }];
    const bytes = montarFichaPdf(pac, p, { jogador: 'Zoé' });
    const cru = Buffer.from(bytes).toString('latin1'), texto = textoDoPdf(bytes);
    // o índice do arquivo aponta para o lugar certo de cada objeto
    const inicio = Number(cru.match(/startxref\n(\d+)/)[1]);
    assert.ok(cru.startsWith('xref', inicio), pac.id);
    [...cru.slice(inicio).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => assert.ok(cru.startsWith(`${i + 1} 0 obj`, Number(m[1])), `${pac.id}: objeto ${i + 1}`));
    for (const t of ['Açucena “Três Luas”', 'Jogador: Zoé', 'Não esqueça: pão à noite.', 'Golpe da manhã', '1d20 + 5  ·  Dano: 1d8']) assert.ok(texto.includes(t), `${pac.id}: ${t}`);
    assert.doesNotMatch(texto, /undefined|NaN|\[object/, pac.id);
    if (pac.aviso_ficha) assert.ok(texto.replace(/\s+/g, ' ').includes(pac.aviso_ficha.split(' ').slice(0, 5).join(' ')), pac.id);
    // nada passa do rodapé
    const paginas = Number(cru.match(/\/Count (\d+)/)[1]);
    assert.ok(paginas >= 2 && texto.includes(`Página ${paginas} de ${paginas}`), pac.id);
    for (const m of cru.matchAll(/ ([-\d.]+) ([-\d.]+) Td/g)) assert.ok(Number(m[1]) >= 0 && Number(m[1]) < 596 && Number(m[2]) > 20 && Number(m[2]) < 842, `${pac.id}: texto fora da página`);
  }
});

test('um pacote mínimo, sem campos nem seções, também gera PDF', () => {
  const pac = { id: 'x', nome: 'X', versao: '1', ficha: { atributos: [{ id: 'a', nome: 'A', tipo: 'numero' }] } };
  const p = novoPersonagem(pac, 'B');
  assert.ok(textoDoPdf(montarFichaPdf(pac, p)).includes('Anotações'));
  assert.equal(calcularFicha(pac, p).a, 0);
});

test('as linhas cabem na largura, mesmo com uma palavra enorme', () => {
  const linhas = quebrar('curto ' + 'x'.repeat(300) + ' fim', 100, 10);
  assert.ok(linhas.length > 5);
  for (const l of linhas) assert.ok(larguraTexto(l, 10) <= 100);
  assert.equal(linhas.join('').replace(/ /g, ''), 'curto' + 'x'.repeat(300) + 'fim');
});

test('o nome do arquivo não leva caracteres proibidos', () => {
  assert.equal(nomeDoArquivo('Ana / "A Bruxa": 2?'), 'Ana A Bruxa 2.pdf');
  assert.equal(nomeDoArquivo('???'), 'Ficha.pdf');
});
