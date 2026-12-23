import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { separarDesenhos, juntarDesenhos, separarCombate, juntarCombate, donosDoToken, juntarApagados, juntarPersonagens, dividirPacote, NOME_ESCONDIDO, cenasParaConta } from '../js/sincronia.js';
import { validarPacote } from '../js/pack.js';

test('armadilha escondida sai do mapa público e volta no mesmo lugar para o mestre', () => {
  const des = [{ t: 'arm', p: [1, 1], o: true }, { t: 'parede', p: [0, 0, 1, 0] }, { t: 'arm', p: [2, 2], o: false }, { t: 'arm', p: [3, 3], o: true }];
  const { publicos, segredos } = separarDesenhos(des);
  assert.deepEqual(publicos, [des[1], des[2]]);
  assert.deepEqual(juntarDesenhos(publicos, segredos), des);
});

test('combate público não diz quem está escondido, e a vez passada por um jogador preserva o segredo', () => {
  const combate = { ativo: true, rodada: 1, vez: 0, parts: [{ id: 'p1', tid: 't1', nome: 'Assassino', ini: 18 }, { id: 'p2', tid: 't2', nome: 'Lia', ini: 9 }] };
  const { publico, segredos } = separarCombate(combate, new Set(['t1']));
  assert.ok(!/Assassino|t1/.test(JSON.stringify(publico)));
  assert.equal(publico.parts[0].nome, NOME_ESCONDIDO);
  assert.deepEqual(juntarCombate({ ...publico, vez: 1 }, segredos), { ...combate, vez: 1 });
});

test('donos do token: quem criou e o dono do personagem ligado', () => {
  const ps = [{ id: 'a', dono: 'ana' }, { id: 'm' }];
  assert.deepEqual(donosDoToken({ cid: 'a' }, ps, 'mestre'), ['ana']);
  assert.deepEqual(donosDoToken({ cid: 'a', dono: 'beto' }, ps, 'mestre'), ['ana', 'beto']);
  assert.deepEqual(donosDoToken({ cid: 'm' }, ps, 'mestre'), ['mestre']);
  assert.deepEqual(donosDoToken({ cid: 'sumiu' }, ps, 'mestre'), []);
});

test('personagem apagado não volta por um aparelho que ainda o tem', () => {
  const r = juntarPersonagens([{ id: 'x', dono: 'eu' }, { id: 'y', dono: 'eu' }], [{ id: 'y', dono: 'eu' }], { x: 5 }, 'eu');
  assert.deepEqual(r.personagens.map(p => p.id), ['y']);
  assert.equal(r.falta, false);
});

test('apagado sem internet: some da nuvem e pede para gravar', () => {
  const r = juntarPersonagens([], [{ id: 'x', dono: 'eu' }], { x: 5 }, 'eu');
  assert.deepEqual(r, { personagens: [], falta: true });
});

test('personagem criado só neste aparelho continua sendo levado para a conta, o de outra pessoa não', () => {
  const r = juntarPersonagens([{ id: 'novo' }, { id: 'dela', dono: 'ana' }], [], {}, 'eu');
  assert.deepEqual(r, { personagens: [{ id: 'novo' }], falta: true });
});

test('personagem da demonstração continua no aparelho e não pede gravação na conta', () => {
  const r = juntarPersonagens([{ id: 'd', demo: true }], [], {}, 'eu');
  assert.deepEqual(r, { personagens: [{ id: 'd', demo: true }], falta: false });
});

test('lista de apagados junta as duas pontas', () => {
  assert.deepEqual(juntarApagados({ a: 1, b: 9 }, { a: 4, c: 2 }), { b: 9, a: 4, c: 2 });
  assert.deepEqual(juntarApagados(undefined, undefined), {});
});

test('pacote grande vai em partes e volta igual', () => {
  const p = JSON.parse(readFileSync(new URL('../packs/orc-3acoes.json', import.meta.url)));
  p.extra = 'é😀'.repeat(200000);
  const { partes, versao } = dividirPacote({ ...p, _embutido: true });
  assert.ok(partes.length > 1);
  assert.ok(partes.every(x => Buffer.byteLength(x) < 1000000 && x.isWellFormed()));
  assert.deepEqual(JSON.parse(partes.join('')), p);
  assert.equal(dividirPacote(p).versao, versao);
  assert.notEqual(dividirPacote({ ...p, versao: '9' }).versao, versao);
});

test('pacote com HTML no lugar de número é recusado', () => {
  const p = JSON.parse(readFileSync(new URL('../packs/exemplo-d20.json', import.meta.url)));
  p.ficha.atributos[0].min = '"><img src=x onerror=alert(1)>';
  assert.equal(validarPacote(p).ok, false);
});

test('cena com imagem que não subiu vai com ela dentro, se couber; senão fica marcada', () => {
  const cenas = [{ id: 'a', cfg: { fundo: '@img:x' } }, { id: 'b', cfg: { fundo: '@img:y' } }, { id: 'c', cfg: { fundo: 'biblioteca/m.jpg' } }];
  const falhas = { x: 'data:' + 'x'.repeat(100), y: 'data:' + 'y'.repeat(900) };
  const r = cenasParaConta(cenas, falhas, 50, 600);
  assert.equal(r.cenas[0].cfg.fundo, falhas.x);
  assert.equal(r.cenas[1].cfg.fundo, '@img:y');
  assert.deepEqual(r.faltam, ['y']);
  assert.ok(JSON.stringify(r.cenas).length + 50 <= 600);
  assert.equal(cenas[0].cfg.fundo, '@img:x'); // não mexe nas cenas do aparelho
  assert.deepEqual(cenasParaConta(cenas, {}, 0, 600), { cenas, faltam: [] });
});
