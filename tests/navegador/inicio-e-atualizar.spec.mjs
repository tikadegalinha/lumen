// Tela inicial (ligar e desligar) e botão Atualizar.
import { readFileSync } from 'node:fs';
import { test, expect, novoPersonagem, naLista, abrirMesa, mapa, irPara } from './base.mjs';

const SW = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
const publicar = (p, versao) => p.context().route('**/sw.js?agora=*', (r) => r.fulfill({
  contentType: 'text/javascript', body: SW.replace(/const VERSAO = '[^']+'/, `const VERSAO = '${versao}'`),
}));
const topo = (p) => p.locator('#btn-atualizar');
const salvo = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lumen.v1')));

test('a tela inicial pode ser desligada e ligada de novo', async ({ abrir }) => {
  const p = await abrir({ estado: null });
  await expect(p.locator('#menu-inicial')).toBeVisible();
  await p.locator('#menu-ao-abrir').uncheck();
  await expect.poll(async () => (await salvo(p))?.menuAoAbrir).toBe(false);
  await p.reload();
  await expect(p.locator('#nome-sistema')).not.toHaveText('…');
  await expect(p.locator('#menu-inicial')).toBeHidden();
  await p.locator('#btn-menu').click();
  await p.locator('#menu-ao-abrir').check();
  await expect.poll(async () => (await salvo(p))?.menuAoAbrir).toBe(true);
  await p.reload();
  await expect(p.locator('#menu-inicial')).toBeVisible();
});

test('a tela inicial abre uma ficha direto', async ({ abrir }) => {
  const p = await abrir({ estado: { jogador: 'Ana' } });
  await novoPersonagem(p, 'Bruna <b>');
  await p.locator('#btn-menu').click();
  await expect(p.locator('#menu-ola')).toContainText('Ana');
  await p.locator('#menu-fichas button', { hasText: 'Bruna <b>' }).click();
  await expect(p.locator('#menu-inicial')).toBeHidden();
  await expect(p.locator('#ficha-nome')).toHaveValue('Bruna <b>');
});

test('sem versão nova, Atualizar avisa e não recarrega', async ({ abrir }) => {
  const p = await abrir();
  await p.evaluate(() => { window.mesmaPagina = true; });
  await topo(p).click();
  await expect(p.locator('#aviso')).toContainText('versão mais nova');
  await expect(topo(p)).toBeEnabled();
  expect(await p.evaluate(() => window.mesmaPagina)).toBe(true);
});

test('sem internet, Atualizar explica e não recarrega', async ({ abrir }) => {
  const p = await abrir();
  await p.context().route('**/sw.js?agora=*', (r) => r.abort());
  await topo(p).click();
  await expect(p.locator('#aviso')).toContainText('Confira a internet');
  await expect(topo(p)).toBeEnabled();
});

test('com versão nova, o botão acende sozinho e só recarrega no toque, sem perder a ficha', async ({ abrir }) => {
  const p = await abrir();
  await publicar(p, 'lumen-99.0.0');
  await p.reload();
  await expect(topo(p)).toHaveClass(/pede/);
  await novoPersonagem(p, 'Caio');
  await p.evaluate(() => { window.mesmaPagina = true; });
  await topo(p).click();
  await expect.poll(() => p.evaluate(() => window.mesmaPagina).catch(() => true)).toBeUndefined();
  await irPara(p, 'personagens');
  await expect(naLista(p, 'Caio')).toBeVisible();
});

test('sem espaço para salvar, não recarrega', async ({ abrir }) => {
  const p = await abrir();
  await publicar(p, 'lumen-99.0.0');
  await p.evaluate(() => { window.mesmaPagina = true; Storage.prototype.setItem = () => { throw new Error('cheio'); }; });
  await topo(p).click();
  await expect(p.locator('#aviso')).toContainText('sem espaço');
  expect(await p.evaluate(() => window.mesmaPagina)).toBe(true);
});

test('de verdade: o service worker troca de versão e o app volta com os arquivos novos', async ({ abrir }) => {
  // o navegador busca sw.js por conta própria, fora do alcance de ctx.route: um servidor à parte publica a versão nova
  const { createServer } = await import('node:http');
  let versao = SW.match(/const VERSAO = '([^']+)'/)[1];
  const primeira = versao;
  const srv = createServer(async (req, res) => {
    const r = await fetch(`http://127.0.0.1:4173${req.url}`);
    let corpo = Buffer.from(await r.arrayBuffer());
    if (/^\/(sw\.js|index\.html|)(\?|$)/.test(req.url)) corpo = Buffer.from(corpo.toString().replaceAll(primeira, versao));
    // como o GitHub Pages: o navegador pode guardar por 10 minutos
    res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'text/plain', 'cache-control': 'max-age=600' }).end(corpo);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  try {
    const p = await abrir({ url: `http://127.0.0.1:${srv.address().port}/`, serviceWorkers: 'allow' });
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload(); // agora a página passa pelo service worker
    await expect(p.locator('#nome-sistema')).not.toHaveText('…');
    await novoPersonagem(p, 'Duda');
    versao = 'lumen-99.0.0';
    await topo(p).click();
    await expect(p.locator('.menu-versao')).toHaveAttribute('data-cache', versao, { timeout: 25_000 });
    await expect(p.locator('#aviso')).toContainText('Lumen atualizado (versão 99.0)');
    await expect.poll(() => p.evaluate(() => caches.keys())).toEqual([versao]);
    await irPara(p, 'personagens');
    await expect(naLista(p, 'Duda')).toBeVisible();
    // e continua abrindo sem internet
    await p.context().setOffline(true);
    await p.reload();
    await expect(p.locator('#nome-sistema')).not.toHaveText('…');
  } finally { srv.closeAllConnections(); srv.close(); }
});

test('numa mesa online, atualizar volta para a mesma mesa sem perder o mapa do aparelho', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [ana] } = await abrirMesa(abrir, 'Ana');
  for (const p of [mestre, ana]) {
    await publicar(p, 'lumen-99.0.0');
    await p.evaluate(() => { window.mesmaPagina = true; });
    await topo(p).click();
    await expect.poll(() => p.evaluate(() => window.mesmaPagina).catch(() => true), { timeout: 20_000 }).toBeUndefined();
    await expect(p.locator('#selo-online')).toContainText('Mesa de teste', { timeout: 20_000 });
    await expect(p.locator('.mesa-online .codigo')).toHaveText(codigo);
    await expect.poll(async () => (await mapa(p)).cols).toBe(21);
  }
  await ana.evaluate(async () => (await import('/js/nuvem.js')).sairDaMesa());
  await expect.poll(async () => (await mapa(ana)).cols).not.toBe(21); // o mapa dela, de antes da mesa
});
