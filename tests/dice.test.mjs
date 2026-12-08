// Testes do motor de dados. Rode no PC com:  node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rolar, avaliar, variaveis, descrever, ErroDeRolagem } from '../js/dice.js';

// RNG previsível: devolve a sequência dada (valores de 1 a lados).
const seq = (...vals) => { let i = 0; return () => vals[i++ % vals.length]; };

test('d20 com modificador', () => {
  assert.equal(rolar('1d20+5', {}, seq(12)).total, 17);
  assert.equal(rolar('d20 - 2', {}, seq(1)).total, -1);
});

test('variáveis com e sem chaves', () => {
  assert.equal(rolar('1d20+{mod_for}', { mod_for: 3 }, seq(10)).total, 13);
  assert.equal(avaliar('floor((for-10)/2)', { for: 15 }).total, 2);
  assert.equal(avaliar('floor((for-10)/2)', { for: 7 }).total, -2);
});

test('manter os maiores: 4d6kh3', () => {
  const r = rolar('4d6kh3', {}, seq(6, 1, 5, 3));
  assert.equal(r.total, 14);
  assert.equal(r.rolagens[0].dados.filter(d => !d.mantido)[0].v, 1);
});

test('manter os menores e descartar', () => {
  assert.equal(rolar('2d20kl1', {}, seq(15, 4)).total, 4);
  assert.equal(rolar('4d6dl1', {}, seq(6, 1, 5, 3)).total, 14);
  assert.equal(rolar('4d6dh1', {}, seq(6, 1, 5, 3)).total, 9);
});

test('dados que explodem', () => {
  // 6 explode, depois 6 explode, depois 2 para
  assert.equal(rolar('1d6!', {}, seq(6, 6, 2)).total, 14);
  assert.equal(rolar('2d10!>=9', {}, seq(9, 3, 4)).total, 16);
  assert.throws(() => rolar('1d1!', {}, seq(1)), ErroDeRolagem);
});

test('parada de sucessos', () => {
  assert.equal(rolar('5d10>=7', {}, seq(7, 10, 2, 6, 8)).total, 3);
  // falhas críticas (1) tiram sucesso
  assert.equal(rolar('4d10>=7f1', {}, seq(1, 8, 1, 3)).total, -1);
});

test('d100 e d%', () => {
  assert.equal(rolar('d%', {}, seq(73)).total, 73);
  assert.equal(rolar('1d100', {}, seq(100)).total, 100);
});

test('FATE 4dF', () => {
  // rng 1..3 mapeia para -1, 0, +1
  assert.equal(rolar('4dF+2', {}, seq(3, 3, 2, 1)).total, 3);
  assert.match(descrever(rolar('4dF', {}, seq(3, 2, 1, 1)).rolagens[0]), /\[\+, 0, −, −\]/);
});

test('faces personalizadas', () => {
  assert.equal(rolar('2d[0,0,1,1,2,3]', {}, seq(6, 3)).total, 4);
  assert.throws(() => rolar('1d[a,b]'), ErroDeRolagem);
});

test('rerrolar uma vez', () => {
  const r = rolar('1d20r1', {}, seq(1, 14));
  assert.equal(r.total, 14);
  assert.equal(r.rolagens[0].dados[0].antes, 1);
});

test('funções e comparações nas fórmulas', () => {
  assert.equal(avaliar('max(1, nivel/2)', { nivel: 7 }).total, 3.5);
  assert.equal(avaliar('if(pv <= 0, 1, 0)', { pv: 0 }).total, 1);
  assert.equal(avaliar('min(3, 5) * 2 + abs(-1)').total, 7);
});

test('lista as variáveis de uma fórmula', () => {
  assert.deepEqual(variaveis('10 + for + {mod_con} * nivel').sort(), ['for', 'mod_con', 'nivel']);
});

test('identificadores que começam com d não viram dado', () => {
  assert.equal(avaliar('dano + des', { dano: 4, des: 2 }).total, 6);
});

test('erros claros', () => {
  assert.throws(() => rolar('1d20+'), ErroDeRolagem);
  assert.throws(() => rolar('1d20 + x'), /desconhecido/);
  assert.throws(() => rolar('2 $ 3'), ErroDeRolagem);
  assert.throws(() => rolar('5000d6'), /demais/);
});

test('RNG real fica dentro do intervalo', () => {
  for (let i = 0; i < 500; i++) {
    const t = rolar('1d6').total;
    assert.ok(t >= 1 && t <= 6);
  }
});

test('quantidade de dados vinda da ficha: {caçar}d6kh1', () => {
  assert.equal(rolar('{acao}d6kh1', { acao: 3 }, seq(2, 6, 4)).total, 6);
  assert.equal(rolar('{acao}d6', { acao: 0 }, seq(5)).total, 0);
  assert.deepEqual(variaveis('{acao}d6kh1 + bonus').sort(), ['acao', 'bonus']);
});

test('faces do dado vindas da ficha e contexto de crítico', async () => {
  const { rolar, contextoDados, avaliar } = await import('../js/dice.js');
  const seq = [6, 6]; const rng = () => seq.shift();
  const r = rolar('1d{a} + 1d{b}', { a: 8, b: 10 }, rng);
  assert.equal(r.total, 12);
  assert.equal(r.rolagens[0].notacao, '1d8');
  const cx = contextoDados(r);
  assert.equal(cx.iguais, 1); assert.equal(cx.maior, 6);
  assert.equal(avaliar('iguais && menor >= 6', cx).total, 1);
  assert.throws(() => rolar('1d{x}', {}));
});
