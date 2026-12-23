// Guia de subida de nível: mostra os passos, confere, aplica e desfaz.
import { test, expect, irPara, novoPersonagem, abrirMesa, naLista } from './base.mjs';

const FOTO = process.env.FOTOS; // pasta para guardar imagens das telas
const foto = (p, nome) => FOTO && p.screenshot({ path: `${FOTO}/${nome}.png` });
// no celular o painel das abas começa fechado, e fecha de novo quando a ficha abre
const painel = async (p) => { const b = p.locator('#btn-painel'); if (await b.isVisible() && await b.getAttribute('aria-expanded') !== 'true') await b.click(); };
const usar = async (p, id) => { await painel(p); await irPara(p, 'pacotes'); await p.locator(`#lista-pacotes [data-usar="${id}"]`).click(); };
const ficha = (p) => p.locator('#ficha');
const guia = (p) => p.locator('.guia-nivel');
const proximo = (p) => guia(p).locator('[data-nv-proximo]').click();
const titulo = (p, t) => expect(guia(p).locator('h3')).toHaveText(t);
const campo = async (p, id, v) => {
  const c = ficha(p).locator(`[data-campo="${id}"]`);
  if (await c.evaluate((e) => e.tagName) === 'SELECT') await c.selectOption(v); else { await c.fill(v); await c.press('Tab'); }
};
async function abrirHeroi(p, nome) { await novoPersonagem(p, nome); await painel(p); await naLista(p, nome).locator('[data-abrir]').click(); }

test('sistema sem nível não mostra o botão', async ({ abrir }) => {
  const p = await abrir();
  await usar(p, 'cairn');
  await abrirHeroi(p, 'Sem Nível');
  await expect(ficha(p)).toBeVisible();
  await expect(p.locator('[data-subir-nivel]')).toHaveCount(0);
});

for (const [onde, opcoes] of [['computador', {}], ['celular', { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }]]) {
  test(`D&D no ${onde}: escolhe, confere, aplica e desfaz`, async ({ abrir }) => {
    const p = await abrir(opcoes);
    await usar(p, 'dnd5e-srd');
    await abrirHeroi(p, 'Kaori');
    for (const [k, v] of [['classe', 'Guerreiro'], ['nivel', '3'], ['constituicao', '15'], ['vida_maxima', '28']]) await campo(p, k, v);
    await foto(p, `${onde}-1-ficha`);
    await ficha(p).locator('[data-subir-nivel]').click();

    await titulo(p, 'Aumento de atributo ou talento');
    await expect(guia(p)).toContainText('Falta escolher 2');
    for (const c of ['constituicao', 'forca']) await guia(p).locator(`[data-nv-ponto="${c}"][data-v="1"]`).click();
    await expect(guia(p)).toContainText('Tudo escolhido');
    await expect(guia(p).locator('[data-nv-ponto="destreza"][data-v="1"]')).toBeDisabled();
    await foto(p, `${onde}-2-atributo`);
    await proximo(p);

    await titulo(p, 'Pontos de Vida');
    await foto(p, `${onde}-3-vida`);
    await proximo(p);
    await titulo(p, 'Confira o que vai mudar');
    await expect(guia(p).locator('.nv-resumo')).toContainText('28 → 40');
    await foto(p, `${onde}-4-conferir`);
    // nada muda antes de aplicar
    await expect(ficha(p).locator('[data-campo="nivel"]')).toHaveValue('3');
    // o guia cabe na largura da tela
    expect(await guia(p).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);

    await guia(p).locator('[data-nv-aplicar]').click();
    await expect(guia(p)).toHaveCount(0);
    await expect(ficha(p).locator('[data-campo="nivel"]')).toHaveValue('4');
    await expect(ficha(p).locator('[data-campo="vida_maxima"]')).toHaveValue('40');
    await expect(ficha(p).locator('[data-campo="constituicao"]')).toHaveValue('16');
    await foto(p, `${onde}-5-depois`);

    await ficha(p).locator('[data-desfazer-nivel]').click();
    await ficha(p).locator('[data-desfazer-nivel]').click();
    await expect(ficha(p).locator('[data-campo="nivel"]')).toHaveValue('3');
    await expect(ficha(p).locator('[data-campo="vida_maxima"]')).toHaveValue('28');
    await expect(ficha(p).locator('[data-campo="constituicao"]')).toHaveValue('15');
    await expect(ficha(p).locator('[data-desfazer-nivel]')).toHaveCount(0);
  });
}

test('rolar a vida vai para o chat, e fechar o guia não deixa rolar de novo', async ({ abrir }) => {
  const p = await abrir();
  await usar(p, 'dnd5e-srd');
  await abrirHeroi(p, 'Bento');
  await campo(p, 'classe', 'Mago');
  await ficha(p).locator('[data-subir-nivel]').click();
  await titulo(p, 'O que sua classe ganha');
  await foto(p, 'mago-1');
  await proximo(p);
  await titulo(p, 'Magias novas');
  await guia(p).locator('[data-nv-novo] input').fill('Escudo');
  await guia(p).locator('[data-nv-novo] input').press('Enter');
  await expect(guia(p).locator('[data-nv-tirar]')).toHaveCount(1);
  // o que ficou digitado também conta
  await guia(p).locator('[data-nv-novo] input').fill('Sono <b>x</b>');
  await proximo(p);
  await guia(p).locator('[data-nv-rolar]').click();
  await expect(guia(p).locator('[data-nv-rolar]')).toContainText('Rolado:');
  const saiu = Number((await guia(p).locator('[data-nv-rolar]').innerText()).match(/\d+/)[0]);
  await expect(p.locator('#chat-mensagens .rolagem')).toHaveCount(1);
  await guia(p).locator('[data-fechar-janela]').click();
  await expect(ficha(p).locator('[data-campo="nivel"]')).toHaveValue('1');
  await ficha(p).locator('[data-subir-nivel]').click();
  await titulo(p, 'Pontos de Vida');
  await guia(p).locator('[data-nv-rolar]').click();
  await expect(p.locator('#chat-mensagens .rolagem')).toHaveCount(1);
  await proximo(p);
  await guia(p).locator('[data-nv-aplicar]').click();
  await expect(ficha(p).locator('[data-campo="vida_maxima"]')).toHaveValue(String(10 + saiu));
  await expect(ficha(p).locator('[data-campo="magias_preparadas"]')).toHaveValue(/Escudo\nSono <b>x<\/b>\nMagias da classe: Truques 3 · Magias preparadas 5 · Espaços 1º×3/);
});

test('Fabula Ultima: classe nova, benefício, poder e o que ficou sem escolher', async ({ abrir }) => {
  const p = await abrir();
  await usar(p, 'fabula-ultima');
  await abrirHeroi(p, 'Lira');
  await campo(p, 'exp', '11');
  await ficha(p).locator('[data-subir-nivel]').click();
  await titulo(p, 'Classe');
  await proximo(p);
  await expect(guia(p).locator('.nv-falta')).toContainText('escolha a classe');
  await guia(p).locator('[data-nv-ir]').click();
  await guia(p).locator('[data-nv-classe="Dançarino"]').click();
  await guia(p).locator('[data-nv-beneficio="0"]').click();
  await foto(p, 'fabula-1-classe');
  await proximo(p);
  await titulo(p, 'Poder de classe: Dançarino');
  await guia(p).locator('[data-nv-nome="Dança"]').click();
  await foto(p, 'fabula-2-poder');
  await proximo(p);
  await expect(guia(p).locator('.nv-falta')).toHaveCount(0);
  await foto(p, 'fabula-3-conferir');
  await guia(p).locator('[data-nv-aplicar]').click();
  for (const [k, v] of [['nivel', '6'], ['exp', '1'], ['classe1', 'Dançarino'], ['classe1_nv', '1'], ['pv_bonus', '5'], ['poderes', 'Dança (Dançarino) NP 1']]) await expect(ficha(p).locator(`[data-campo="${k}"]`)).toHaveValue(v);
});

test('Três ações: talentos e perícia', async ({ abrir }) => {
  const p = await abrir();
  await usar(p, await p.evaluate(async () => (await (await fetch('packs/orc-3acoes.json')).json()).id));
  await abrirHeroi(p, 'Rui');
  await campo(p, 'classe', 'Guerreiro'); await campo(p, 'nivel', '2');
  await ficha(p).locator('[data-subir-nivel]').click();
  await proximo(p); await titulo(p, 'Proficiências da classe');
  await proximo(p); await titulo(p, 'Aumento de perícia');
  await guia(p).locator('[data-nv-ponto="p_atletismo"][data-v="1"]').click();
  await foto(p, 'tres-acoes-pericia');
  await proximo(p); await titulo(p, 'Talentos novos');
  await guia(p).getByLabel('Talento geral').fill('Vitalidade');
  await proximo(p);
  await guia(p).locator('[data-nv-aplicar]').click();
  await expect(ficha(p).locator('[data-campo="p_atletismo"]')).toHaveValue('2');
  await expect(ficha(p).locator('[data-campo="talentos"]')).toHaveValue('Talento geral (nível 3): Vitalidade');
});

test('mesa online: o jogador sobe de nível e o mestre vê; o mestre pode desfazer', async ({ abrir }) => {
  test.skip(!process.env.FIRESTORE_EMULATOR_HOST, 'precisa dos emuladores');
  const { mestre, pessoas: [ana] } = await abrirMesa(abrir, 'Ana');
  await novoPersonagem(ana, 'Tainá');
  await naLista(ana, 'Tainá').locator('[data-levar]').click();
  await irPara(mestre, 'personagens');
  await naLista(mestre, 'Tainá').locator('[data-abrir]').click();
  await naLista(ana, 'Tainá').locator('[data-abrir]').click();
  await ficha(ana).locator('[data-subir-nivel]').click();
  await proximo(ana);
  await guia(ana).locator('[data-nv-aplicar]').click();
  await expect(ficha(mestre).locator('[data-campo="nivel"]')).toHaveValue('2');
  await ficha(mestre).locator('[data-desfazer-nivel]').click();
  await ficha(mestre).locator('[data-desfazer-nivel]').click();
  await expect(ficha(ana).locator('[data-campo="nivel"]')).toHaveValue('1');
});
