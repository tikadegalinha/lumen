// Telas do Lumen sem conta e sem internet: menu, abas, chat, ficha, mapa, combate e pacotes.
import { readFileSync } from 'node:fs';
import { test, expect, irPara, falar, novoPersonagem, naLista, porNoMapa, porCriatura, mapa, token, posicao, clicarCasa } from './base.mjs';

const EXEMPLO = JSON.parse(readFileSync(new URL('../../packs/exemplo-d20.json', import.meta.url)));

test('primeira visita: o menu abre e "Continuar a mesa" leva ao mapa', async ({ abrir }) => {
  const p = await abrir({ estado: null });
  await expect(p.locator('#menu-inicial')).toBeVisible();
  await p.locator('[data-menu="continuar"]').click();
  await expect(p.locator('#menu-inicial')).toBeHidden();
  await expect(p.locator('#mapa')).toBeVisible();
});

test('o menu leva às fichas e às mesas online', async ({ abrir }) => {
  const p = await abrir();
  for (const [botao, aba] of [['fichas', 'personagens'], ['online', 'online']]) {
    await p.locator('#btn-menu').click();
    await p.locator(`[data-menu="${botao}"]`).click();
    await expect(p.locator('#menu-inicial')).toBeHidden();
    await expect(p.locator(`#aba-${aba}`)).toBeVisible();
  }
});

test('cada aba mostra só o próprio painel', async ({ abrir }) => {
  const p = await abrir();
  const abas = await p.locator('.abas [data-aba]').evaluateAll((l) => l.map((b) => b.dataset.aba));
  expect(abas).toEqual(expect.arrayContaining(['chat', 'personagens', 'combate', 'online']));
  for (const aba of abas) {
    await irPara(p, aba);
    await expect(p.locator('.aba-conteudo:visible')).toHaveCount(1);
    await expect(p.locator(`#aba-${aba}`)).toBeVisible();
    await expect(p.locator(`#aba-${aba}`)).not.toBeEmpty();
  }
});

test('todos os sistemas embutidos carregam e abrem uma ficha', async ({ abrir }) => {
  const p = await abrir();
  await irPara(p, 'pacotes');
  const nomes = p.locator('#lista-pacotes li');
  expect(await nomes.count()).toBeGreaterThanOrEqual(9);
  const ids = await p.locator('#lista-pacotes [data-usar]').evaluateAll((l) => l.map((b) => b.dataset.usar));
  for (const id of ids) {
    await irPara(p, 'pacotes');
    await p.locator(`#lista-pacotes [data-usar="${id}"]`).click();
    await irPara(p, 'personagens');
    await p.locator('#btn-novo-personagem').click();
    await expect(p.locator('#ficha section').first()).toBeVisible();
    expect(await p.locator('#ficha').innerText(), `ficha de ${id}`).not.toMatch(/NaN|undefined|\[object/);
    await p.locator('#ficha [data-fechar]').click();
  }
});

test.describe('chat e dados', () => {
  test('mensagem, rolagem com nome e rolagem inválida', async ({ abrir }) => {
    const p = await abrir({ estado: { jogador: 'Ana' } });
    const chat = p.locator('#chat-mensagens');
    await falar(p, 'Olá, mesa! <b>teste</b>');
    await expect(chat.locator('.msg').last()).toContainText('Ana');
    await expect(chat.locator('.msg').last()).toContainText('Olá, mesa! <b>teste</b>'); // texto, nunca HTML
    await falar(p, '/r 1d1+4 # Ataque');
    await expect(chat.locator('.rolagem').last().locator('.total')).toHaveText('5');
    await expect(chat.locator('.rolagem').last()).toContainText('Ataque');
    await falar(p, '/r 1d20+{nao_existe}');
    await expect(chat.locator('.msg.erro')).toContainText('Não consegui rolar');
  });

  test('botão de dado rola e a conversa continua depois de recarregar', async ({ abrir }) => {
    const p = await abrir();
    await irPara(p, 'chat');
    await p.locator('[data-dado="d6"]').click();
    const total = await p.locator('.rolagem .total').innerText();
    expect(Number(total)).toBeGreaterThanOrEqual(1);
    expect(Number(total)).toBeLessThanOrEqual(6);
    await falar(p, 'fica guardado');
    await expect.poll(() => p.evaluate(() => localStorage.getItem('lumen.v1'))).toContain('fica guardado');
    await p.reload();
    await expect(p.locator('#chat-mensagens')).toContainText('fica guardado');
    await expect(p.locator('.rolagem .total')).toHaveText(total);
  });
});

test.describe('ficha', () => {
  test('mudar um atributo recalcula a ficha e rola com o valor novo', async ({ abrir }) => {
    const p = await abrir();
    await novoPersonagem(p, 'Tainá');
    await p.locator('#lista-personagens [data-abrir]').click();
    const ficha = p.locator('#ficha');
    await ficha.locator('[data-campo="agilidade"]').fill('16');
    await ficha.locator('[data-campo="agilidade"]').press('Tab');
    await expect(ficha.locator('.calc', { hasText: 'Defesa' }).locator('output')).toHaveText('13');
    await ficha.locator('[data-rolar]', { hasText: 'Teste de Agilidade' }).click();
    await irPara(p, 'chat');
    const r = p.locator('.rolagem').last();
    await expect(r).toContainText('Tainá');
    const n = Number(await r.locator('.total').innerText());
    expect(n).toBeGreaterThanOrEqual(4);
    expect(n).toBeLessThanOrEqual(23);
  });

  test('os botões de + e − mudam a vida, e tudo fica salvo', async ({ abrir }) => {
    const p = await abrir();
    await novoPersonagem(p, 'Bento');
    await p.locator('#lista-personagens [data-abrir]').click();
    const vida = p.locator('#ficha [data-recurso="vida"]');
    const antes = Number(await vida.inputValue());
    await p.locator('#ficha [data-rec="vida"][data-delta="-1"]').click();
    await expect(vida).toHaveValue(String(antes - 1));
    await expect.poll(() => p.evaluate(() => JSON.parse(localStorage.getItem('lumen.v1')).personagens?.[0]?.recursos.vida)).toBe(antes - 1);
    await p.reload();
    await irPara(p, 'personagens');
    await p.locator('#lista-personagens [data-abrir]').click();
    await expect(p.locator('#ficha-nome')).toHaveValue('Bento');
    await expect(vida).toHaveValue(String(antes - 1));
  });

  test('apagar pede confirmação', async ({ abrir }) => {
    const p = await abrir();
    await novoPersonagem(p, 'Some');
    await p.locator('#lista-personagens [data-abrir]').click();
    await p.locator('#ficha [data-apagar]').click();
    await expect(p.locator('#lista-personagens')).toContainText('Some');
    await p.locator('#ficha [data-apagar]').click();
    await expect(p.locator('#lista-personagens')).not.toContainText('Some');
    await expect(p.locator('#ficha')).toBeHidden();
  });
});

test.describe('mapa', () => {
  test('token entra, é escolhido com um clique, anda pelo teclado e desfaz', async ({ abrir }) => {
    const p = await abrir();
    await novoPersonagem(p, 'Iara');
    await porNoMapa(p, 'Iara');
    await expect(p.locator('#painel-token')).toBeVisible();
    await p.locator('#painel-token [data-tk="fechar"]').click();
    await expect(p.locator('#painel-token')).toBeHidden();
    const [x, y] = await posicao(p, 'Iara');
    await clicarCasa(p, [x, y]);
    await expect(p.locator('#painel-token [data-tkc="nome"]')).toHaveValue('Iara');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('ArrowDown');
    expect(await posicao(p, 'Iara')).toEqual([x + 1, y + 1]);
    await p.locator('#btn-desfazer').click();
    expect(await posicao(p, 'Iara')).toEqual([x + 1, y]);
  });

  test('dano no token baixa a vida da ficha e avisa no chat', async ({ abrir }) => {
    const p = await abrir();
    await novoPersonagem(p, 'Rui');
    await porNoMapa(p, 'Rui');
    const vida = p.locator('#painel-token .vida-token b');
    const antes = Number(await vida.innerText());
    await p.locator('#tk-valor').fill('3');
    await p.locator('#painel-token [data-tk="dano"]').click();
    await expect(vida).toHaveText(String(antes - 3));
    await expect(p.locator('#chat-mensagens')).toContainText('Rui levou 3 de dano');
    await p.locator('#painel-token [data-tk="ficha"]').click();
    await expect(p.locator('#ficha [data-recurso="vida"]')).toHaveValue(String(antes - 3));
  });

  test('token escondido some na visão dos jogadores', async ({ abrir }) => {
    const p = await abrir();
    await porCriatura(p, 'Guardião de musgo');
    const casa = await posicao(p, 'Guardião de musgo');
    await p.locator('#painel-token [data-tkc="oculto"]').check();
    await p.locator('#painel-token [data-tk="fechar"]').click();
    await p.locator('#btn-como-jogador').click();
    await clicarCasa(p, casa);
    await expect(p.locator('#painel-token')).toBeHidden();
    await p.locator('#btn-como-jogador').click();
    await clicarCasa(p, casa);
    await expect(p.locator('#painel-token')).toBeVisible();
  });

  test('cena guardada volta com o tamanho e os tokens', async ({ abrir }) => {
    const p = await abrir();
    await porCriatura(p, 'Rato de túnel');
    await irPara(p, 'montar');
    await p.locator('[data-cfg="cols"]').fill('30');
    await p.locator('[data-cfg="cols"]').press('Tab');
    await p.locator('#cena-nome').fill('Túnel');
    await p.locator('[data-m="cena-salvar"]').click();
    await p.locator('[data-m="limpar-tokens"]').click();
    await p.locator('[data-m="limpar-tokens"]').click();
    expect((await mapa(p)).tokens).toHaveLength(0);
    await p.locator('#aba-montar li', { hasText: 'Túnel' }).locator('[data-cena-usar]').click();
    expect((await mapa(p)).cols).toBe(30);
    expect(await token(p, 'Rato de túnel')).toBeTruthy();
  });
});

test('combate: começa, passa a vez, vira a rodada e encerra', async ({ abrir }) => {
  const p = await abrir();
  await novoPersonagem(p, 'Lia');
  await porNoMapa(p, 'Lia');
  await porCriatura(p, 'Rato de túnel');
  await irPara(p, 'combate');
  await p.locator('#aba-combate [data-c="todos"]').click();
  await expect(p.locator('.iniciativa [data-ini]')).toHaveCount(2);
  await p.locator('#aba-combate [data-c="comecar"]').click();
  const vez = p.locator('#vez');
  await expect(vez).toContainText('Rodada 1');
  const primeiro = await vez.locator('b').innerText();
  await vez.locator('[data-c="proximo"]').click();
  await expect(vez.locator('b')).not.toHaveText(primeiro);
  await vez.locator('[data-c="proximo"]').click();
  await expect(vez).toContainText('Rodada 2');
  await expect(vez.locator('b')).toHaveText(primeiro);
  await p.locator('#aba-combate [data-c="fim"]').click();
  await expect(vez).toBeHidden();
});

test.describe('pacotes de sistema', () => {
  const arquivo = (nome, texto) => ({ name: nome, mimeType: 'application/json', buffer: Buffer.from(texto) });

  test('um pacote importado entra em uso e fica salvo', async ({ abrir }) => {
    const p = await abrir();
    await irPara(p, 'pacotes');
    await p.locator('#arquivo-pacote').setInputFiles(arquivo('meu.json', JSON.stringify({ ...EXEMPLO, id: 'meu-sistema', nome: 'Meu Sistema' })));
    await expect(p.locator('#nome-sistema')).toHaveText('Meu Sistema');
    await expect.poll(() => p.evaluate(() => localStorage.getItem('lumen.v1'))).toContain('meu-sistema');
    await p.reload();
    await expect(p.locator('#nome-sistema')).toHaveText('Meu Sistema');
  });

  test('um arquivo inválido é recusado com explicação', async ({ abrir }) => {
    const p = await abrir();
    const antes = await p.locator('#nome-sistema').innerText();
    await irPara(p, 'pacotes');
    await p.locator('#arquivo-pacote').setInputFiles(arquivo('ruim.json', '{ isto não é json'));
    await expect(p.locator('#resultado-pacote')).toContainText('não é um JSON válido');
    await expect(p.locator('#nome-sistema')).toHaveText(antes);
  });
});

test.describe('atalhos de rolagem e PDF', () => {
  const salvarAtalho = async (p, { nome, formula, dano = '' }) => {
    for (const [k, v] of Object.entries({ nome, formula, dano })) await p.locator(`.janela [name="${k}"]`).fill(v);
    await p.locator('.janela [type="submit"]').click();
  };

  test('atalho criado na ficha rola no chat, acompanha a ficha e fica salvo', async ({ abrir }) => {
    const p = await abrir({ estado: { pacoteAtivo: EXEMPLO.id } });
    await novoPersonagem(p, 'Dora');
    await naLista(p, 'Dora').locator('[data-abrir]').click();
    await p.locator('#ficha [data-editar-atalhos]').click();
    await salvarAtalho(p, { nome: 'Soco', formula: '1d1+{nao_existe}' });
    await expect(p.locator('.erro-atalho')).toContainText('nao_existe');
    await salvarAtalho(p, { nome: 'Soco', formula: '1d1+{forca}', dano: 'ataque_total * 2' });
    await expect(p.locator('.janela [data-at-lista]')).toContainText('Soco');
    await p.locator('.janela [data-fechar-janela]').click();
    await p.locator('#ficha [data-campo="forca"]').fill('16');
    await p.locator('#ficha [data-campo="forca"]').press('Tab');
    await p.locator('#ficha [data-fechar]').click();
    // o chat passou a falar como a Dora, e continua assim depois de recarregar
    await expect.poll(() => p.evaluate(() => localStorage.getItem('lumen.v1'))).toContain('"forca":16');
    await p.reload();
    await irPara(p, 'chat');
    await p.locator('#atalhos-chat [data-atalho]', { hasText: 'Soco' }).click();
    const rol = p.locator('#chat-mensagens .rolagem');
    await expect(rol).toHaveCount(2);
    await expect(rol.first().locator('.total')).toHaveText('17');
    await expect(rol.last().locator('.total')).toHaveText('34');
    await expect(rol.last().locator('.autor')).toHaveText('Dora');
  });

  test('sem personagem também há atalhos, e dá para mudar, ordenar e apagar', async ({ abrir }) => {
    const p = await abrir();
    await irPara(p, 'chat');
    await p.locator('#btn-atalhos').click();
    await salvarAtalho(p, { nome: 'Um', formula: '/r 1d6' });
    await salvarAtalho(p, { nome: 'Dois', formula: '2d6' });
    const nomes = p.locator('#atalhos-chat button');
    await expect(nomes).toHaveText(['Um', 'Dois']);
    await p.getByRole('button', { name: 'Subir Dois' }).click();
    await expect(nomes).toHaveText(['Dois', 'Um']);
    await p.locator('.janela li', { hasText: 'Um' }).locator('[data-at-editar]').click();
    await salvarAtalho(p, { nome: 'Três', formula: '3d6' });
    await expect(nomes).toHaveText(['Dois', 'Três']);
    await p.getByRole('button', { name: 'Apagar Dois' }).click();
    await expect(nomes).toHaveText(['Três']);
  });

  test('uma rolagem pronta da ficha vira atalho com dois toques', async ({ abrir }) => {
    const p = await abrir({ estado: { pacoteAtivo: EXEMPLO.id } });
    await novoPersonagem(p, 'Dora');
    await naLista(p, 'Dora').locator('[data-abrir]').click();
    await p.locator('#ficha [data-editar-atalhos]').click();
    const pronta = EXEMPLO.ficha.rolagens[0];
    await p.locator('[data-at-copiar]').selectOption({ label: pronta.nome });
    await p.locator('.janela [type="submit"]').click();
    await expect(p.locator('#ficha [data-atalho]')).toHaveText(pronta.nome);
  });

  test('a ficha baixa em PDF, com retrato e letras de outros alfabetos', async ({ abrir }) => {
    const p = await abrir({ estado: { pacoteAtivo: EXEMPLO.id, jogador: 'Zoé' } });
    await novoPersonagem(p, 'Ivan');
    await p.evaluate(async () => {
      const { estado, mudou } = await import('/js/store.js');
      estado.personagens[0].retrato = 'icones/icone-192.png'; estado.personagens[0].notas = 'Иван 🐉'; mudou('personagens');
    });
    await naLista(p, 'Ivan').locator('[data-abrir]').click();
    const [baixado] = await Promise.all([p.waitForEvent('download'), p.locator('#ficha [data-pdf]').click()]);
    expect(baixado.suggestedFilename()).toBe('Ivan.pdf');
    const pdf = readFileSync(await baixado.path(), 'latin1');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.match(/\/Subtype \/Image/g).length).toBeGreaterThanOrEqual(2); // o retrato e a anotação
  });
});

test.describe('celular', () => {
  const CELULAR = { viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true };

  test('o painel abre e fecha, e nada passa da largura da tela', async ({ abrir }) => {
    const p = await abrir(CELULAR);
    const lateral = p.locator('.lateral');
    await expect(lateral).not.toBeInViewport();
    await p.locator('#btn-painel').tap();
    await expect(lateral).toBeInViewport();
    await p.locator('#btn-painel').tap();
    await expect(lateral).not.toBeInViewport();
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });

  test('o menu mostra a aba escolhida, e a ficha nova não fica atrás do painel', async ({ abrir }) => {
    const p = await abrir(CELULAR);
    for (const [botao, alvo] of [['fichas', '#btn-novo-personagem'], ['online', '#aba-online'], ['manuais', '#busca-compendio']]) {
      await p.locator('#btn-menu').tap();
      await p.locator(`[data-menu="${botao}"]`).tap();
      if (botao === 'manuais') await p.locator('[data-manual]').first().tap();
      await expect(p.locator(alvo)).toBeInViewport();
      await expect(p.locator('#btn-painel')).toHaveText('✕ Fechar painel');
      await p.locator('#btn-painel').tap();
      await expect(p.locator('.lateral')).not.toBeInViewport();
    }
    await p.locator('#btn-menu').tap();
    await p.locator('[data-menu="fichas"]').tap();
    await p.locator('#btn-novo-personagem').tap();
    await expect(p.locator('.lateral')).not.toBeInViewport();
    await p.locator('#ficha [data-fechar]').tap();
    await expect(p.locator('#ficha')).toBeHidden();
  });

  test('a ficha cabe na tela', async ({ abrir }) => {
    const p = await abrir(CELULAR);
    await irPara(p, 'personagens');
    await p.locator('#btn-novo-personagem').evaluate((b) => b.click());
    const r = await p.locator('#ficha').boundingBox();
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(375);
    expect(await p.locator('#ficha').evaluate((f) => f.scrollWidth - f.clientWidth)).toBeLessThanOrEqual(0);
  });
});
