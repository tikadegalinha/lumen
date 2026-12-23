// Proteção das mesas: tenta ler e gravar direto no banco, sem passar pelas telas, com as regras de firestore.rules.
// Os documentos atacados são os que o próprio app gravou, então os testes não dependem do formato deles.
import {
  test, expect, irPara, falar, novoPersonagem, naLista, porCriatura, posicao,
  criarConta, abrirMesa, noBanco, uid,
} from './base.mjs';

const NEGADO = { erro: 'permission-denied' };

test('quem não está na mesa não lê nem grava nada dela', async ({ abrir }) => {
  const { mestre, codigo } = await abrirMesa(abrir);
  await falar(mestre, 'segredo da mesa');
  await porCriatura(mestre, 'Rato de túnel');
  const m = `mesas/${codigo}`;
  await expect.poll(async () => (await noBanco(mestre, 'listar', `${m}/tokens`)).docs?.length).toBe(1);

  const fora = await abrir({ online: true });
  await criarConta(fora, 'Intruso');
  for (const parte of ['membros', 'estado', 'tokens', 'fichas', 'eventos', 'privado']) {
    expect(await noBanco(fora, 'listar', `${m}/${parte}`), `listar ${parte}`).toEqual(NEGADO);
    expect(await noBanco(fora, 'gravar', `${m}/${parte}/invasao`, { j: '{}', uid: await uid(fora), de: await uid(fora) }), `gravar ${parte}`).toEqual(NEGADO);
  }
  expect(await noBanco(fora, 'ler', `${m}/estado/mapa`)).toEqual(NEGADO);
  expect(await noBanco(fora, 'listar', 'mesas'), 'listar todas as mesas').toEqual(NEGADO);
});

test('sem conta não se lê nada, nem o nome da mesa', async ({ abrir }) => {
  const { codigo } = await abrirMesa(abrir);
  const p = await abrir({ online: true });
  await irPara(p, 'online');
  await expect(p.locator('#form-login')).toBeVisible();
  expect(await noBanco(p, 'ler', `mesas/${codigo}`)).toEqual(NEGADO);
  expect(await noBanco(p, 'ler', `mesas/${codigo}/estado/mapa`)).toEqual(NEGADO);
});

test('os dados pessoais são só do dono da conta', async ({ abrir }) => {
  const { mestre, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  await novoPersonagem(bia, 'Aurora');
  const dados = `users/${await uid(bia)}/dados/principal`;
  await expect.poll(async () => JSON.stringify((await noBanco(bia, 'ler', dados)).docs)).toContain('Aurora');
  expect(await noBanco(mestre, 'ler', dados)).toEqual(NEGADO);
  expect(await noBanco(mestre, 'gravar', dados, { j: '{}' })).toEqual(NEGADO);
});

test('o jogador não toma a mesa nem muda o mapa', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  const m = `mesas/${codigo}`, eu = await uid(bia);
  expect(await noBanco(bia, 'mudar', m, { mestre: eu })).toEqual(NEGADO);
  expect(await noBanco(bia, 'apagar', m)).toEqual(NEGADO);
  for (const d of ['mapa', 'fundo']) expect(await noBanco(bia, 'gravar', `${m}/estado/${d}`, { j: '{}', src: '' }), d).toEqual(NEGADO);
  expect(await noBanco(bia, 'apagar', `${m}/membros/${await uid(mestre)}`), 'expulsar o mestre').toEqual(NEGADO);
});

test('o jogador não muda nem apaga a ficha de outro jogador', async ({ abrir }) => {
  const { codigo, pessoas: [bia, caio] } = await abrirMesa(abrir, 'Bia', 'Caio');
  await novoPersonagem(bia, 'Aurora');
  await naLista(bia, 'Aurora').locator('[data-levar]').click();
  await irPara(caio, 'personagens');
  await expect(naLista(caio, 'Aurora')).toContainText('Bia');
  const fichas = `mesas/${codigo}/fichas`;
  const [f] = (await noBanco(bia, 'listar', fichas)).docs;
  expect(await noBanco(caio, 'mudar', `${fichas}/${f.id}`, { j: '{}' })).toEqual(NEGADO);
  expect(await noBanco(caio, 'mudar', `${fichas}/${f.id}`, { uid: await uid(caio) }), 'virar dono').toEqual(NEGADO);
  expect(await noBanco(caio, 'apagar', `${fichas}/${f.id}`)).toEqual(NEGADO);
});

test('ninguém fala no lugar de outra pessoa', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  const m = `mesas/${codigo}`, dela = await uid(mestre), eu = await uid(bia);
  expect(await noBanco(bia, 'gravar', `${m}/eventos/falso`, { tipo: 'texto', autor: 'Mestra', texto: 'oi', uid: dela, hora: 1 })).toEqual(NEGADO);
  expect(await noBanco(bia, 'gravar', `${m}/privado/falso`, { tipo: 'sussurro', texto: 'oi', de: dela, para: eu, hora: 1 })).toEqual(NEGADO);
});

test('sussurros não podem ser lidos por um terceiro da mesma mesa', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [bia, caio] } = await abrirMesa(abrir, 'Bia', 'Caio');
  await expect(mestre.locator('#aba-online')).toContainText('Bia');
  await falar(mestre, '/w Bia o anel é falso');
  await expect(bia.locator('.msg.privado')).toContainText('o anel é falso');
  const privado = `mesas/${codigo}/privado`, dela = await uid(bia);
  const { docs: [s] } = await noBanco(bia, 'listar', privado, null, ['para', '==', dela]);
  expect(s.texto).toBe('o anel é falso');
  expect(await noBanco(caio, 'listar', privado)).toEqual(NEGADO);
  expect(await noBanco(caio, 'listar', privado, null, ['para', '==', dela])).toEqual(NEGADO);
  expect(await noBanco(caio, 'ler', `${privado}/${s.id}`)).toEqual(NEGADO);
});

test('o jogador não apaga o token do mestre', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  await porCriatura(mestre, 'Rato de túnel');
  await expect.poll(() => posicao(bia, 'Rato de túnel')).toBeTruthy();
  const tokens = `mesas/${codigo}/tokens`;
  const [t] = (await noBanco(bia, 'listar', tokens)).docs;
  expect(await noBanco(bia, 'apagar', `${tokens}/${t.id}`)).toEqual(NEGADO);
});

test('o jogador não regrava o token do mestre', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  await porCriatura(mestre, 'Rato de túnel');
  await expect.poll(() => posicao(bia, 'Rato de túnel')).toBeTruthy();
  const tokens = `mesas/${codigo}/tokens`;
  const [{ id, ...dados }] = (await noBanco(bia, 'listar', tokens)).docs;
  expect(await noBanco(bia, 'gravar', `${tokens}/${id}`, { ...dados, em: Date.now() })).toEqual(NEGADO);
  expect(await noBanco(bia, 'gravar', `${tokens}/${id}`, { ...dados, dono: await uid(bia) }), 'virar dono').toEqual(NEGADO);
});

test('os dados de um token escondido não chegam ao jogador', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  await porCriatura(mestre, 'Guardião de musgo');
  await expect.poll(() => posicao(bia, 'Guardião de musgo')).toBeTruthy();
  await mestre.locator('#painel-token [data-tkc="oculto"]').check();
  const doBanco = async () => JSON.stringify(await Promise.all(['tokens', 'estado'].map((c) => noBanco(bia, 'listar', `mesas/${codigo}/${c}`))));
  await expect.poll(doBanco).not.toContain('Guardião de musgo');
  await expect.poll(() => bia.evaluate(async () => JSON.stringify((await import('/js/store.js')).estado.mesa))).not.toContain('Guardião de musgo');
});

test('o jogador só pede dano em nome próprio, nunca cura, e não vê nem apaga pedidos', async ({ abrir }) => {
  const { mestre, codigo, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  const danos = `mesas/${codigo}/danos`, eu = await uid(bia), certo = { uid: eu, tid: 'nenhum', valor: 3, hora: 1 };
  expect(await noBanco(bia, 'gravar', `${danos}/a`, { ...certo, uid: await uid(mestre) }), 'no nome de outro').toEqual(NEGADO);
  for (const valor of [-5, 0, '3', 1.5]) expect(await noBanco(bia, 'gravar', `${danos}/a`, { ...certo, valor }), `valor ${valor}`).toEqual(NEGADO);
  expect(await noBanco(bia, 'listar', danos)).toEqual(NEGADO);
  expect(await noBanco(bia, 'apagar', `${danos}/a`)).toEqual(NEGADO);
  expect(await noBanco(bia, 'gravar', `${danos}/a`, certo)).toEqual({ ok: true });
  const deFora = await abrir({ online: true });
  await criarConta(deFora, 'Intruso');
  expect(await noBanco(deFora, 'gravar', `${danos}/b`, { ...certo, uid: await uid(deFora) })).toEqual(NEGADO);
});
