// Rolagem secreta e aviso de vez, com cada pessoa no próprio navegador.
import { test, expect, irPara, falar, novoPersonagem, naLista, porNoMapa, porCriatura, abrirMesa, noBanco, token, uid } from './base.mjs';

const chat = (p) => p.locator('#chat-mensagens');
const secretas = (p) => p.locator('#chat-mensagens .msg.rolagem.privado');
// tudo o que o aparelho recebeu da mesa, não só o que está na tela
const recebeu = (p) => p.evaluate(async () => { const { NUVEM } = await import('/js/nuvem.js'); const { estado } = await import('/js/store.js'); return JSON.stringify([NUVEM.eventos, NUVEM.privado, estado.chat]); });

// legendas dos dados 3D que rolaram na tela
const anotar3d = (p) => p.evaluate(() => {
  window.vistos3d = '';
  new MutationObserver(() => { window.vistos3d += document.querySelector('#dados-3d').textContent; }).observe(document.querySelector('#dados-3d'), { childList: true, subtree: true, characterData: true });
});
const vistos3d = (p) => p.evaluate(() => window.vistos3d);

test('rolagem secreta: a do jogador chega só ao mestre, a do mestre a ninguém', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [bia, caio] } = await abrirMesa(abrir, 'Bia', 'Caio');
  for (const p of [mestre, bia, caio]) await anotar3d(p);
  await irPara(bia, 'chat');
  await bia.locator('#btn-secreta').click();
  await expect(bia.locator('#nota-secreta')).toContainText('só você e o mestre');
  await falar(bia, '/r 1d6+40 # Furtividade');
  await expect(secretas(bia)).toContainText('Furtividade');
  await expect(secretas(mestre)).toContainText('Só você e Bia veem');
  await expect(secretas(mestre).locator('.total')).toHaveText(await secretas(bia).locator('.total').innerText());
  for (const p of [mestre, bia]) expect(await vistos3d(p)).toContain('Furtividade');

  await falar(mestre, '/rs 1d8+70 # Percepção');
  await expect(secretas(mestre).last()).toContainText('Só você vê');
  await irPara(mestre, 'chat');
  await mestre.locator('#btn-secreta').click();
  await mestre.locator('[data-dado="d20"]').click();
  await expect(secretas(mestre)).toHaveCount(3);
  await mestre.locator('#btn-secreta').click();
  await expect(mestre.locator('#nota-secreta')).toBeHidden();
  await falar(mestre, '/r 1d1+90 # Aberta'); // marca que tudo já chegou aos outros
  for (const p of [bia, caio]) await expect(chat(p)).toContainText('91');

  expect(await vistos3d(mestre)).toContain('Percepção');
  expect(await vistos3d(caio)).toContain('Aberta'); // os dados abertos rolam na tela dele; os secretos, não
  for (const x of ['Furtividade', 'Percepção']) expect(await vistos3d(caio)).not.toContain(x);
  expect(await vistos3d(bia)).not.toContain('Percepção');
  const doCaio = await recebeu(caio), daBia = await recebeu(bia);
  for (const x of ['Furtividade', 'Percepção']) expect(doCaio).not.toContain(x);
  expect(daBia).not.toContain('Percepção');
  await expect(secretas(caio)).toHaveCount(0);
  await expect(secretas(bia)).toHaveCount(1);
  // nem pedindo direto ao banco
  for (const [p, dono] of [[caio, bia], [caio, mestre], [bia, mestre]]) {
    expect((await noBanco(p, 'listar', `mesas/${codigo}/privado`, null, ['de', '==', await uid(dono)])).erro).toBe('permission-denied');
  }
  expect((await noBanco(caio, 'listar', `mesas/${codigo}/privado`)).erro).toBe('permission-denied');
});

test('o modo secreto continua ligado ao recarregar, e fórmula errada não vaza no chat', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  await irPara(mestre, 'chat');
  await mestre.locator('#btn-secreta').click();
  await falar(mestre, '/r 1d20+{armadilha}');
  await expect(mestre.locator('#aviso')).toContainText('Não consegui rolar');
  await expect.poll(() => mestre.evaluate(() => JSON.parse(localStorage.getItem('lumen.v1')).secreta)).toBe(codigo);
  await mestre.reload();
  await expect(mestre.locator('#btn-secreta')).toBeHidden(); // fora da mesa não há de quem esconder
  await irPara(mestre, 'online');
  await mestre.locator(`[data-abrir-mesa="${codigo}"]`).click();
  await irPara(mestre, 'chat');
  await expect(mestre.locator('#btn-secreta')).toHaveAttribute('aria-pressed', 'true');
  await falar(mestre, 'Olá, mesa');
  await expect(chat(bia)).toContainText('Olá, mesa');
  expect(await recebeu(bia)).not.toContain('armadilha');
});

const espiar = async (p) => p.evaluate(() => {
  window.avisos = { som: 0, vibra: [] };
  const { start } = OscillatorNode.prototype;
  OscillatorNode.prototype.start = function (...a) { if (this.context.state === 'running') window.avisos.som++; return start.apply(this, a); };
  navigator.vibrate = (v) => { window.avisos.vibra.push(v); return true; };
});
const avisos = (p) => p.evaluate(() => [window.avisos.som / 6, window.avisos.vibra.length]); // cada aviso são 6 osciladores

test('aviso de vez: som e vibração só no aparelho de quem joga agora', async ({ abrir }) => {
  const celular = (o) => abrir({ ...o, hasTouch: true, isMobile: true });
  const { mestre, pessoas: [bia, caio] } = await abrirMesa(celular, 'Bia', 'Caio');
  for (const [p, nome] of [[bia, 'Nina'], [caio, 'Tião']]) {
    await novoPersonagem(p, nome);
    await naLista(p, nome).locator('[data-levar]').click();
    await expect(naLista(p, nome).locator('[data-levar]')).toContainText('Na mesa');
    await porNoMapa(p, nome);
    await expect.poll(() => token(mestre, nome)).toBeTruthy(); // um de cada vez: ainda dá para perder um token posto no mesmo instante
  }
  await porCriatura(mestre, 'Rato de túnel');
  for (const p of [bia, caio]) await expect.poll(() => token(p, 'Rato de túnel')).toBeTruthy();
  for (const p of [mestre, bia, caio]) await espiar(p);

  await irPara(mestre, 'combate');
  await mestre.locator('[data-c="todos"]').click();
  for (const [nome, ini] of [['Nina', 30], ['Tião', 20], ['Rato de túnel', 10]]) {
    const campo = mestre.locator('.iniciativa li', { hasText: nome }).locator('input');
    await campo.fill(String(ini)); await campo.press('Tab');
  }
  await mestre.locator('#aba-combate [data-c="comecar"]').click();
  await expect(bia.locator('#vez')).toContainText('Sua vez: Nina');
  await expect.poll(() => avisos(bia)).toEqual([1, 1]);
  await expect(bia).toHaveTitle(/^● Sua vez/);
  await expect(caio.locator('#vez')).toContainText('Vez de Nina');
  expect(await avisos(caio)).toEqual([0, 0]);

  // a própria Bia passa a vez; Caio desligou a vibração
  await caio.locator('#btn-som').click();
  await caio.locator('[data-som="avisoVibra"]').click();
  await caio.locator('[data-som="fechar"]').click();
  await bia.locator('#vez [data-c="proximo"]').click();
  await expect(caio.locator('#aviso')).toContainText('É a sua vez: Tião');
  await expect.poll(() => avisos(caio)).toEqual([1, 0]);
  await expect(bia).toHaveTitle('Lumen');

  // vez da criatura: avisa o mestre, porque foi o Caio quem passou
  await caio.locator('#vez [data-c="proximo"]').click();
  await expect(mestre.locator('#aviso')).toContainText('Vez de Rato de túnel');
  await expect.poll(() => avisos(mestre)).toEqual([1, 1]);

  await mestre.locator('#vez [data-c="proximo"]').click();
  await expect.poll(() => avisos(bia)).toEqual([2, 2]);
  expect(await avisos(caio)).toEqual([1, 0]);
  expect(await avisos(mestre)).toEqual([1, 1]);
  await mestre.locator('#aba-combate [data-c="fim"]').click();
  await expect(bia.locator('#vez')).toBeHidden();
  await expect(bia).toHaveTitle('Lumen');
});
