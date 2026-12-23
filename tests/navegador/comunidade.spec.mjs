// Botão de sugestões e galeria de sistemas, com uma galeria de mentira no lugar da publicada.
import { readFileSync } from 'node:fs';
import { test, expect } from './base.mjs';

const EXEMPLO = JSON.parse(readFileSync(new URL('../../packs/exemplo-d20.json', import.meta.url)));
const PACOTE = { ...EXEMPLO, id: 'nevoa-ferro', nome: 'Névoa e Ferro', autor: 'Ana <b>x</b>' };
const abrirPeloMenu = async (p, botao) => { await p.locator('#btn-menu').click(); await p.locator(`[data-menu="${botao}"]`).click(); };
const naGaleria = async (p, ...pacotes) => {
  await p.route('**/galeria/galeria.json', (r) => r.fulfill({ json: pacotes.map(({ id, nome, versao, autor, licenca, descricao }) => ({ id, nome, versao, autor: autor || 'x', licenca: licenca || 'x', descricao: descricao || 'x' })) }));
  for (const x of pacotes) await p.route(`**/galeria/pacotes/${x.id}.json`, (r) => r.fulfill({ json: x }));
};

test('o relato de erro leva o texto e o aparelho, sem dados pessoais', async ({ abrir }) => {
  const p = await abrir({ estado: { jogador: 'Fulana de Tal' } });
  await abrirPeloMenu(p, 'sugestoes');
  await p.locator('[data-sug="erro"]').click();
  await p.locator('#sug-texto').fill('não abre & fecha?');
  const url = new URL(await p.locator('#sug-enviar').getAttribute('href'));
  expect(url.origin + url.pathname).toBe('https://github.com/tikadegalinha/lumen/issues/new');
  expect(url.searchParams.get('template')).toBe('erro.yml');
  expect(url.searchParams.get('texto')).toBe('não abre & fecha?');
  expect(url.searchParams.get('onde')).toMatch(/^Lumen .*Chrome.*tela 1366×768/);
  expect(decodeURIComponent(url.href)).not.toContain('Fulana');
});

test('instala um sistema da galeria, atualiza e recusa arquivo com defeito', async ({ abrir }) => {
  const p = await abrir();
  await naGaleria(p, PACOTE, { id: 'quebrado', nome: 'Quebrado', versao: '1', compendio: { itens: [null] } });
  await abrirPeloMenu(p, 'galeria');
  await expect(p.locator('.gal-item').first()).toContainText('Ana <b>x</b>'); // texto, nunca HTML
  await p.locator('[data-gal="quebrado"]').click();
  await expect(p.locator('#aviso')).toContainText('defeito');
  await p.locator('[data-gal="nevoa-ferro"]').click();
  await expect(p.locator('#nome-sistema')).toHaveText('Névoa e Ferro');
  await expect(p.locator('.gal-item').first()).toContainText('instalado');
  await p.keyboard.press('Escape');

  await naGaleria(p, { ...PACOTE, versao: '9.0.0' });
  await abrirPeloMenu(p, 'galeria');
  await expect(p.locator('[data-gal="nevoa-ferro"]')).toHaveText('Atualizar');
});

test('o sistema da própria pessoa só é trocado depois de confirmar, e pode ser compartilhado', async ({ abrir }) => {
  const p = await abrir({ estado: { pacotesImportados: [{ ...PACOTE, nome: 'O meu' }], pacoteAtivo: PACOTE.id } });
  await naGaleria(p, PACOTE);
  await abrirPeloMenu(p, 'galeria');
  await p.locator('[data-gal="nevoa-ferro"]').click();
  await expect(p.locator('[data-gal="nevoa-ferro"]')).toContainText('Toque de novo');
  await expect(p.locator('#nome-sistema')).toHaveText('O meu');
  await p.locator('#gal-compartilhar').click();
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator('[data-baixar]').click()]);
  expect(d.suggestedFilename()).toBe('nevoa-ferro.json');
  await expect(p.locator('.gal-passos a')).toHaveAttribute('href', /template=sistema\.yml/);
});
