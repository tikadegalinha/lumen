// Dados 3D: todos veem o mesmo resultado cair, e só quem recebe a rolagem.
import { test, expect, falar, irPara, abrirMesa, criarConta, entrarMesa, uid, noBanco } from './base.mjs';

const legenda = (p) => p.locator('.dados-3d-legenda');
const ultima = (p) => p.locator('.rolagem').last();
// anota cada legenda que aparece: a animação some sozinha e o teste pode chegar tarde
const anotar = (p) => p.evaluate(() => {
  window.cairam = [];
  const l = document.querySelector('.dados-3d-legenda');
  new MutationObserver(() => { if (!l.hidden) window.cairam.push(l.textContent); }).observe(l, { attributes: true, attributeFilter: ['hidden'] });
});
const cairam = (p) => p.evaluate(() => window.cairam);

test('o chat guarda o resultado até os dados caírem; o botão liga e desliga', async ({ abrir }) => {
  const p = await abrir();
  await falar(p, '/r 2d6+3 # Machado');
  await expect(ultima(p)).toContainText('rolando');
  await expect(ultima(p).locator('.total')).toHaveCount(0);
  await expect(legenda(p)).toBeVisible();
  const total = await ultima(p).locator('.total').innerText();
  await expect(legenda(p).locator('b')).toHaveText(total);
  await expect(legenda(p)).toContainText('Machado');
  await expect(p.locator('#dados-3d')).toBeHidden(); // some sozinho

  await p.locator('#btn-dados3d').click();
  await expect(p.locator('#btn-dados3d')).toHaveAttribute('aria-pressed', 'false');
  await falar(p, '/r 1d20');
  await expect(p.locator('.rolagem .total')).toHaveCount(2, { timeout: 500 });
  await expect(p.locator('#dados-3d')).toBeHidden();
  await p.waitForTimeout(400); // o app junta as mudanças antes de salvar
  await p.reload();
  await expect(p.locator('#btn-dados3d')).toHaveAttribute('aria-pressed', 'false');
});

test('conta sem dado não rola nada, e a conversa antiga não rola de novo', async ({ abrir }) => {
  const p = await abrir();
  await falar(p, '/r 2+3');
  await expect(ultima(p).locator('.total')).toHaveText('5', { timeout: 500 });
  await falar(p, '/r 1d6');
  await expect(p.locator('.rolagem .total')).toHaveCount(2);
  await p.waitForTimeout(400);
  await p.reload();
  await expect(p.locator('.rolagem .total')).toHaveCount(2, { timeout: 500 });
  await expect(p.locator('#dados-3d')).toBeHidden();
});

test('quem pede menos movimento no aparelho começa sem os dados 3D', async ({ abrir }) => {
  const p = await abrir({ reducedMotion: 'reduce' });
  await expect(p.locator('#btn-dados3d')).toHaveAttribute('aria-pressed', 'false');
  await falar(p, '/r 1d20');
  await expect(ultima(p).locator('.total')).toBeVisible({ timeout: 500 });
});

test('celular: com o painel aberto, os dados caem por cima dele e não travam os toques', async ({ abrir }) => {
  const p = await abrir({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  await p.locator('#btn-painel').click();
  await p.locator('[data-dado="d20"]').click();
  await expect(p.locator('#dados-3d')).toHaveCSS('width', '390px');
  await p.locator('[data-dado="d6"]').click();
  await expect(p.locator('.rolagem .total')).toHaveCount(2);
});

test('na mesa: todos veem os mesmos dados, quem entra depois não vê os antigos, e o privado só aparece para quem recebe', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [bia, caio] } = await abrirMesa(abrir, 'Bia', 'Caio');
  for (const p of [mestre, bia, caio]) { await irPara(p, 'chat'); await anotar(p); }
  await falar(bia, '/r 1d20+2 # Percepção');
  for (const p of [mestre, bia, caio]) await expect.poll(async () => (await cairam(p)).length).toBe(1);
  const [visto] = await cairam(bia);
  expect(visto).toContain('Percepção');
  expect(await cairam(mestre)).toEqual([visto]); expect(await cairam(caio)).toEqual([visto]);

  const dani = await abrir({ online: true });
  await criarConta(dani, 'Dani'); await anotar(dani);
  await entrarMesa(dani, codigo); await irPara(dani, 'chat');
  await expect(dani.locator('.rolagem .total')).toHaveCount(1);
  expect(await cairam(dani)).toEqual([]);

  // rolagem que só o mestre e a Bia recebem
  const { ok } = await noBanco(bia, 'gravar', `mesas/${codigo}/privado/r1`, {
    tipo: 'rolagem', de: await uid(bia), para: await uid(mestre), autor: 'Bia', paraNome: 'Mestra', texto: '', rotulo: 'Furtividade', expressao: '1d20', total: 19, detalhes: ['1d20 [19] = 19'], marca: '',
    hora: Date.now(), dados3d: JSON.stringify({ g: [{ f: 20, d: [[19, '']] }] }),
  });
  expect(ok).toBe(true);
  for (const p of [mestre, bia]) await expect.poll(async () => (await cairam(p)).at(-1)).toContain('Furtividade');
  await falar(mestre, 'fim');
  for (const p of [caio, dani]) {
    await expect(p.locator('#chat-mensagens')).toContainText('fim');
    expect((await cairam(p)).join()).not.toContain('Furtividade');
  }
});
