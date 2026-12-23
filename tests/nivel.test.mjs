import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validarPacote, novoPersonagem, calcularFicha } from '../js/pack.js';
import { estadoNivel, passosDoNivel, montarNivel, aplicarNivel, desfazerNivel } from '../js/nivel-regras.js';

const ler = (a) => JSON.parse(readFileSync(new URL(`../packs/${a}.json`, import.meta.url)));
const dnd = ler('dnd5e-srd'), orc = ler('orc-3acoes'), fab = ler('fabula-ultima'), d20 = ler('exemplo-d20');
const heroi = (pac, valores = {}) => { const p = novoPersonagem(pac, 'X'); Object.assign(p.valores, valores); const v = calcularFicha(pac, p); for (const c of pac.ficha.campos) if (c.tipo === 'recurso' && c.inicial === undefined) p.recursos[c.id] = v[c.id + '_max']; return p; };
const passo = (pac, p, tipo, E) => passosDoNivel(pac, p, E).find(s => s.tipo === tipo);
// escolhe por título do passo, para o teste não depender da posição
const subir = (pac, p, porTitulo = {}) => {
  const E = {};
  for (let volta = 0; volta < 3; volta++) for (const s of passosDoNivel(pac, p, E)) if (porTitulo[s.titulo]) E[s.id] = porTitulo[s.titulo];
  const m = montarNivel(pac, p, E); aplicarNivel(p, m); return m;
};

test('só os sistemas com nível têm o guia, e os guias são válidos', () => {
  for (const a of ['cairn', 'd100-orc', 'fate-core', 'forged-dark', 'ironsworn']) { const pac = ler(a); assert.equal(estadoNivel(pac, novoPersonagem(pac)), null, a); }
  for (const pac of [dnd, orc, fab, d20]) { assert.deepEqual(validarPacote(pac).erros, [], pac.id); assert.ok(estadoNivel(pac, novoPersonagem(pac)).pode); }
});

test('montar não mexe na ficha, e desfazer volta tudo, em todos os níveis e classes', () => {
  for (const pac of [dnd, orc, fab, d20]) {
    const classes = pac.nivel.classe ? pac.ficha.atributos.find(a => a.id === pac.nivel.classe).opcoes : [null];
    for (const classe of classes) {
      const p = heroi(pac, classe ? { classe } : {}), { maximo } = estadoNivel(pac, p);
      while (estadoNivel(pac, p).pode) {
        const antes = structuredClone(p), m = montarNivel(pac, p, {});
        assert.deepEqual(p, antes);
        aplicarNivel(p, m);
        assert.ok(Object.values(calcularFicha(pac, p)).every(x => typeof x !== 'number' || Number.isFinite(x)));
        const copia = structuredClone(p);
        assert.ok(desfazerNivel(pac, copia));
        assert.deepEqual([copia.valores, copia.recursos], [antes.valores, antes.recursos], `${pac.id} ${classe} ${antes.valores.nivel}`);
      }
      assert.equal(p.valores.nivel, maximo);
      assert.ok(p.niveis.length <= 5);
    }
  }
});

test('D&D: cada classe do pacote tem 20 níveis de números, dado de vida e quatro níveis de subclasse', () => {
  const opcoes = dnd.ficha.atributos.find(a => a.id === 'classe').opcoes;
  assert.deepEqual(Object.keys(dnd.nivel.classes).sort(), [...opcoes].sort());
  const subs = { 'Bárbaro': [3, 6, 10, 14], Bardo: [3, 6, 14], Bruxo: [3, 6, 10, 14], 'Clérigo': [3, 6, 17], Druida: [3, 6, 10, 14], Feiticeiro: [3, 6, 14, 18], 'Guardião': [3, 7, 11, 15], Guerreiro: [3, 7, 10, 15, 18], Ladino: [3, 9, 13, 17], Mago: [3, 6, 10, 14], Monge: [3, 6, 11, 17], Paladino: [3, 7, 15, 20] };
  for (const [nome, c] of Object.entries(dnd.nivel.classes)) {
    assert.ok([6, 8, 10, 12].includes(c.dado), nome);
    assert.deepEqual(Object.keys(c.subclasse.niveis).map(Number), subs[nome], nome);
  }
});

test('D&D: vida com valor fixo, Constituição que sobe vale para os níveis anteriores, e anão ganha +1', () => {
  const p = heroi(dnd, { classe: 'Guerreiro', especie: 'Anão', nivel: 3, constituicao: 15, vida_maxima: 28 });
  const m = subir(dnd, p, { 'Aumento de atributo ou talento': { pontos: { constituicao: 1, forca: 1 } } });
  // fixo 6 + mod 3 + anão 1 + 1 de cada um dos 3 níveis anteriores
  assert.equal(p.valores.vida_maxima, 28 + 6 + 3 + 1 + 3);
  assert.deepEqual([p.recursos.vida, p.recursos.dados_vida, p.recursos.vida_temp], [41, 4, 0]);
  assert.deepEqual([p.valores.constituicao, p.valores.forca, p.valores.nivel], [16, 11, 4]);
  assert.deepEqual(m.pendencias, []);
  assert.ok(m.resumo.some(x => x.nome === 'Mod. Constituição' && x.de === '+2' && x.para === '+3'));
});

test('D&D: vida rolada nunca dá menos de 1', () => {
  const p = heroi(dnd, { classe: 'Mago', constituicao: 3, vida_maxima: 3 });
  subir(dnd, p, { 'Pontos de Vida': { modo: 'rolar', valor: 1 } });
  assert.equal(p.valores.vida_maxima, 4);
});

test('D&D: aumentos de atributo nos níveis certos e no máximo 20', () => {
  const niveis = (classe) => Array.from({ length: 19 }, (_, i) => i + 1).filter(nivel => passosDoNivel(dnd, heroi(dnd, { classe, nivel })).some(s => s.titulo === 'Aumento de atributo ou talento')).map(n => n + 1);
  assert.deepEqual(niveis('Mago'), [4, 8, 12, 16]);
  assert.deepEqual(niveis('Guerreiro'), [4, 6, 8, 12, 14, 16]);
  assert.deepEqual(niveis('Ladino'), [4, 8, 10, 12, 16]);
  const p = heroi(dnd, { classe: 'Mago', nivel: 3, inteligencia: 19 });
  subir(dnd, p, { 'Aumento de atributo ou talento': { pontos: { inteligencia: 2 } } });
  assert.equal(p.valores.inteligencia, 20);
});

test('D&D: espaços de magia e números trocam a linha antiga em vez de repetir', () => {
  const p = heroi(dnd, { classe: 'Mago', magias_preparadas: 'Luz' });
  while (p.valores.nivel < 20) subir(dnd, p);
  const l = p.valores.magias_preparadas.split('\n');
  assert.equal(l[0], 'Luz');
  assert.deepEqual(l.slice(1), ['Magias da classe: Truques 5 · Magias preparadas 25 · Espaços 1º×4, 2º×3, 3º×3, 4º×3, 5º×3, 6º×2, 7º×2, 8º×1, 9º×1']);
  const b = heroi(dnd, { classe: 'Bruxo', nivel: 10 }); subir(dnd, b);
  assert.match(b.valores.magias_preparadas, /Espaços 5º×3 \(Magia de Pacto\)/);
  const g = heroi(dnd, { classe: 'Paladino', nivel: 4 }); subir(dnd, g);
  assert.match(g.valores.magias_preparadas, /Espaços 1º×4, 2º×2$/);
});

test('D&D: subclasse do SRD é lembrada, e a dracônica dá mais vida', () => {
  const p = heroi(dnd, { classe: 'Feiticeiro', nivel: 2, vida_maxima: 10 });
  subir(dnd, p, { 'Sua subclasse': { modo: 'pronta' } });
  assert.equal(p.valores.vida_maxima, 10 + 4 + 3);
  subir(dnd, p);
  assert.equal(p.valores.vida_maxima, 17 + 4 + 1);
  p.valores.nivel = 5;
  assert.ok(passo(dnd, p, 'subclasse').conhecida);
});

test('D&D: característica que muda a ficha respeita o próprio limite', () => {
  const p = heroi(dnd, { classe: 'Bárbaro', nivel: 19, forca: 24, constituicao: 20, vida_maxima: 200 });
  subir(dnd, p);
  assert.deepEqual([p.valores.forca, p.valores.constituicao], [25, 24]);
  assert.equal(p.valores.vida_maxima, 200 + 7 + 7 + 2 * 19);
  const m = heroi(dnd, { classe: 'Monge', nivel: 13 }); subir(dnd, m);
  assert.equal(m.valores.prof_res_carisma, true);
});

test('Três ações: meia melhoria a partir de +4, e o grau de perícia tem limite por nível', () => {
  const p = heroi(orc, { classe: 'Guerreiro', nivel: 4, m_for: 4, m_des: 1 });
  subir(orc, p, { 'Melhorias de atributo': { pontos: { m_for: 1, m_des: 1, m_con: 1, m_sab: 1 } } });
  assert.deepEqual([p.valores.m_for, p.valores.m_des], [4, 2]);
  assert.match(p.valores.talentos, /Meia melhoria: Modificador de Força/);
  p.valores.nivel = 9;
  subir(orc, p, { 'Melhorias de atributo': { pontos: { m_for: 1 } } });
  assert.equal(p.valores.m_for, 5);
  assert.doesNotMatch(p.valores.talentos, /Meia melhoria/);
  const q = heroi(orc, { classe: 'Guerreiro', nivel: 2 });
  const lim = (nivel) => { q.valores.nivel = nivel; return passosDoNivel(orc, q).find(s => s.titulo === 'Aumento de perícia')?.limite; };
  assert.deepEqual([lim(1), lim(2), lim(6), lim(14)], [undefined, 4, 6, 8]);
  q.valores.classe = 'Ladino';
  assert.equal(lim(1), 4);
});

test('Fabula Ultima: classe, poder, experiência e domínio', () => {
  const p = heroi(fab, { classe1: 'Furioso', classe1_nv: 4, classe2: 'Ladino', classe2_nv: 1, poderes: 'Provocar (Furioso) NP 1', exp: 12, pv_bonus: 5 });
  assert.equal(passo(fab, p, 'poder'), undefined);
  subir(fab, p, { Classe: { nome: 'Furioso' }, 'Poder de classe': { nome: 'Provocar' } });
  assert.deepEqual([p.valores.classe1_nv, p.valores.exp, p.valores.pv_bonus, p.valores.nivel], [5, 2, 5, 6]);
  assert.equal(p.valores.poderes, 'Provocar (Furioso) NP 2');
  // classe nova: entra na vaga livre com o benefício escolhido
  subir(fab, p, { Classe: { nome: 'Dançarino', beneficio: 1 }, 'Poder de classe': { nome: 'Dança' } });
  assert.deepEqual([p.valores.classe3, p.valores.classe3_nv, p.valores.pm_bonus, p.valores.exp], ['Dançarino', 1, 5, 2]);
  // três classes abertas: nenhuma nova até dominar uma
  assert.equal(passo(fab, p, 'classe').opcoes.novas.length, 0);
  p.valores.classe1_nv = 9;
  const E = { 0: { nome: 'Furioso' } }, d = passo(fab, p, 'dominio', E);
  assert.match(d.opcoes[0].requisito, /furioso/i);
  p.valores.classe1_nv = 10;
  assert.ok(passo(fab, p, 'classe').opcoes.novas.length > 0);
});

test('desfazer mantém o que a pessoa mudou depois de subir', () => {
  const p = heroi(dnd, { classe: 'Bárbaro', vida_maxima: 14, tracos: 'Visão no escuro' });
  subir(dnd, p);
  p.valores.equipamento = 'Corda'; p.valores.tracos += '\nAmigo do rei'; p.recursos.vida = 1;
  assert.ok(desfazerNivel(dnd, p));
  assert.equal(p.valores.equipamento, 'Corda');
  assert.equal(p.valores.tracos, 'Visão no escuro\nAmigo do rei');
  assert.deepEqual([p.valores.nivel, p.valores.vida_maxima, p.recursos.vida], [1, 14, 1]);
  assert.equal(desfazerNivel(dnd, p), false);
  // mudou o nível à mão: o desfazer antigo não vale mais
  subir(dnd, p); p.valores.nivel = 7;
  assert.equal(estadoNivel(dnd, p).desfazer, null);
});

test('guia com defeito é recusado com explicação, sem quebrar', () => {
  const erros = (nivel) => validarPacote({ ...structuredClone(d20), nivel }).erros.join('\n');
  assert.match(erros([]), /precisa ser um objeto/);
  assert.match(erros({ campo: 'zzz', passos: [] }), /"zzz" não é um atributo/);
  assert.match(erros({ campo: 'nivel' }), /falta "passos"/);
  assert.match(erros({ campo: 'nivel', passos: [{ tipo: 'x', titulo: 'a' }, null] }), /tipo "x" não existe/);
  assert.match(erros({ campo: 'nivel', passos: [{ tipo: 'somar', titulo: 'a', campos: ['origem2'], pontos: 1, limite: 'zz(' }] }), /"limite"/);
  assert.match(erros({ campo: 'nivel', passos: [{ tipo: 'poder', titulo: 'a' }] }), /multiclasse/);
});
