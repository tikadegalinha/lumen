// Som da mesa: o mestre toca e todos ouvem, cada um no seu volume.
import { test, expect, irPara, criarConta, criarMesa, entrarMesa, abrirMesa, noBanco } from './base.mjs';

// anota o que começa a tocar e mede o que sai de verdade
const escuta = () => {
  window.sons = [];
  const { start } = AudioBufferSourceNode.prototype, { connect } = AudioNode.prototype;
  AudioBufferSourceNode.prototype.start = function (quando, ponto) { window.sons.push({ laco: this.loop, dur: this.buffer.duration, ponto }); return start.apply(this, arguments); };
  AudioNode.prototype.connect = function (destino, ...r) {
    if (destino === this.context.destination) { window.medidor = this.context.createAnalyser(); connect.call(this, window.medidor); }
    return connect.call(this, destino, ...r);
  };
};
const volume = (p) => p.evaluate(async () => {
  let maior = 0; const v = new Float32Array(2048);
  for (let i = 0; i < 12; i++) { window.medidor?.getFloatTimeDomainData(v); maior = Math.max(maior, Math.hypot(...v) / Math.sqrt(v.length)); await new Promise(r => setTimeout(r, 40)); }
  return maior;
});
const efeitos = (p) => p.evaluate(() => window.sons.filter(s => !s.laco).length);
const lacos = (p) => p.evaluate(() => window.sons.filter(s => s.laco).length);
const abrirSom = (p) => p.locator('#btn-som').click();
const tocar = (p, qual) => p.locator(`[data-som="${qual}"]`).click();
const comEscuta = (abrir) => async (o) => { const p = await abrir(o); await p.evaluate(escuta); return p; };

test('sozinho no aparelho: toca, troca e para', async ({ abrir }) => {
  const p = await comEscuta(abrir)({});
  await abrirSom(p);
  await tocar(p, 'musicas|taverna');
  await expect.poll(() => volume(p)).toBeGreaterThan(0.005);
  await expect(p.locator('[data-som="musicas|taverna"]')).toHaveAttribute('aria-pressed', 'true');
  await tocar(p, 'efeitos|espada');
  await expect.poll(() => efeitos(p)).toBe(1);
  await tocar(p, 'mudo');
  await expect.poll(() => volume(p)).toBeLessThan(0.0005);
  await tocar(p, 'mudo');
  await tocar(p, 'musicas|taverna');
  await expect.poll(() => volume(p)).toBeLessThan(0.0005);
});

test('na mesa: o jogador ouve o mestre, não manda no som e tem o próprio volume', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [bia] } = await abrirMesa(comEscuta(abrir), 'Bia');
  await abrirSom(mestre); await abrirSom(bia);
  await expect(bia.locator('#painel-som')).toContainText('Nada tocando');
  await expect(bia.locator('.som-grade')).toHaveCount(0);

  await tocar(mestre, 'musicas|combate');
  await tocar(mestre, 'ambientes|chuva');
  await expect(bia.locator('#painel-som')).toContainText('Combate');
  await expect(bia.locator('#painel-som')).toContainText('Chuva');
  await expect.poll(() => volume(bia)).toBeGreaterThan(0.005);

  await tocar(mestre, 'efeitos|rugido');
  await tocar(mestre, 'efeitos|espada');
  await expect.poll(() => efeitos(bia)).toBe(2);
  expect(await efeitos(mestre)).toBe(2); // o próprio efeito não volta da nuvem

  await tocar(bia, 'mudo');
  await expect.poll(() => volume(bia)).toBeLessThan(0.0005);
  expect(await volume(mestre)).toBeGreaterThan(0.005);
  expect((await noBanco(bia, 'gravar', `mesas/${codigo}/estado/som`, { j: '{}' })).erro).toBe('permission-denied');

  // quem entra no meio pega a música, mas não os efeitos que já passaram
  const caio = await comEscuta(abrir)({ online: true });
  await criarConta(caio, 'Caio');
  await entrarMesa(caio, codigo);
  await expect.poll(() => lacos(caio)).toBe(2);
  expect(await efeitos(caio)).toBe(0);
  await expect.poll(() => volume(caio)).toBeGreaterThan(0.005);

  await irPara(bia, 'online');
  await bia.locator('[data-on="sair-mesa"]').click();
  await expect(bia.locator('#painel-som')).not.toContainText('Tocando');
  await expect(bia.locator('.som-grade [aria-pressed="true"]')).toHaveCount(0);

  await tocar(mestre, 'musicas|combate'); await tocar(mestre, 'ambientes|chuva');
  await expect.poll(() => volume(caio)).toBeLessThan(0.0005);
});

test('página aberta sem nenhum toque: o botão pede um toque e aí a mesa toca', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  await abrirSom(mestre);
  await tocar(mestre, 'musicas|estrada');
  await expect(bia.locator('#btn-som')).toHaveClass(/ativo/);
  const aba = await bia.context().newPage(); // outra aba da Bia, que já está na conta
  await aba.addInitScript(() => { // o Playwright conta como toque: aqui o som só sai depois de um clique de verdade
    const Original = window.AudioContext; let tocou = false;
    window.AudioContext = class extends Original {
      constructor() { super(); this.suspend(); }
      get state() { return tocou ? super.state : 'suspended'; }
      resume() { return tocou ? super.resume() : Promise.reject(new DOMException('sem toque', 'NotAllowedError')); }
    };
    addEventListener('click', () => { tocou = true; }, true);
  });
  await aba.goto(`/?mesa=${codigo}`);
  await expect(aba.locator('#btn-som')).toContainText('Ouvir a mesa');
  await aba.locator('#btn-som').click();
  await expect(aba.locator('#btn-som')).toHaveClass(/ativo/);
  await expect(aba.locator('#painel-som')).toBeHidden();
});
