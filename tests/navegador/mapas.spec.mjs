// Importar mapas com paredes, portas e luzes (Universal VTT).
import { test, expect, irPara, abrirMesa, mapa, clicarCasa, criarConta, entrarConta, esperarNuvem, noBanco, uid } from './base.mjs';

const P = (x, y) => ({ x, y });
// duas salas separadas por uma parede com porta no meio, e uma luz na segunda
const planta = (image) => JSON.stringify({
  format: 0.3, resolution: { map_origin: P(0, 0), map_size: P(30, 20), pixels_per_grid: 100 },
  line_of_sight: [[P(15, 0), P(15, 9)], [P(15, 10), P(15, 20)]], objects_line_of_sight: [[P(4, 4), P(5, 4), P(5, 5)]],
  portals: [{ position: P(15, 9.5), bounds: [P(15, 9), P(15, 10)], rotation: 1.57, closed: true, freestanding: false }],
  environment: { baked_lighting: false, ambient_light: 'ff101010' },
  lights: [{ position: P(22, 9.5), range: 4, intensity: 1, color: 'ffeccd8b', shadows: true }], image,
});
// imagem cheia de ruído: o pior caso para o tamanho
const ruido = (page) => page.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 3000; c.height = 2000;
  const x = c.getContext('2d'), d = x.createImageData(3000, 2000), b = new Uint32Array(d.data.buffer);
  for (let i = 0; i < b.length; i++) b[i] = 0xff000000 | (Math.random() * 0xffffff);
  x.putImageData(d, 0, 0);
  return c.toDataURL('image/jpeg', 0.7).split(',')[1];
});
async function escolher(page, nome, texto) {
  await irPara(page, 'montar');
  const [abriu] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-m="mapa-vtt"]').click()]);
  await abriu.setFiles({ name: nome, mimeType: 'application/octet-stream', buffer: Buffer.from(texto) });
}

test('o mestre importa um mapa e tudo entra pronto; outro mapa leva as paredes embora', async ({ abrir }) => {
  const p = await abrir();
  await escolher(p, 'foto.txt', 'não é mapa');
  await expect(p.locator('#aviso')).toContainText('não é um mapa');
  await escolher(p, 'Cripta.dd2vtt', planta(await ruido(p)));
  await expect(p.locator('#vtt-resumo')).toContainText('30×20 casas, 4 trechos de parede, 1 porta ou janela e 1 luz');
  await p.locator('#vtt-usar').click();
  const m = await mapa(p);
  expect([m.cols, m.rows, m.fundoNome, m.vis, m.visR]).toEqual([30, 20, 'Cripta', true, 3]);
  expect(m.des.map((d) => d.t)).toEqual(['parede', 'parede', 'parede', 'parede', 'porta', 'luz']);
  expect(m.fundo.length).toBeLessThanOrEqual(900000);
  await p.locator('.ferramentas [data-modo="desenho"]').click();
  await p.locator('[data-des="abrir"]').click();
  await clicarCasa(p, [14, 9]);
  expect((await mapa(p)).des.find((d) => d.t === 'porta').ab).toBe(true);
  await irPara(p, 'montar');
  await p.locator('[data-m="mapa-pronto"]').click();
  await p.locator('.janela [data-arq]').first().click();
  expect((await mapa(p)).des).toEqual([]);
});

test('na mesa online o mapa importado chega inteiro ao jogador, mesmo com imagem pesada', async ({ abrir }) => {
  const { mestre, pessoas: [bia] } = await abrirMesa(abrir, 'Bia');
  await escolher(mestre, 'Cripta.uvtt', planta(await ruido(mestre)));
  await mestre.locator('#vtt-usar').click();
  await expect.poll(async () => (await mapa(bia)).cols).toBe(30);
  await expect.poll(async () => (await mapa(bia)).fundo?.length).toBeGreaterThan(100000);
  // o mapa do mestre não pode voltar para o anterior enquanto a imagem sobe
  expect((await mapa(mestre)).fundo?.length).toBe((await mapa(bia)).fundo.length);
  expect((await mapa(mestre)).cols).toBe(30);
  expect((await mapa(bia)).des).toEqual((await mapa(mestre)).des);
  await expect(bia.locator('#aba-montar')).toBeHidden();
});

// ---------- cenas com imagens pesadas ----------
const cena = (page, nome) => page.locator('#aba-montar li', { hasText: nome });
const letrasDasCenas = (page) => page.evaluate(async () => JSON.stringify((await import('/js/store.js')).estado.cenas).length);
const letrasSalvas = (page) => page.evaluate(() => localStorage.getItem('lumen.v1').length);
async function guardarCenas(page, ...nomes) {
  for (const nome of nomes) {
    await escolher(page, `${nome}.dd2vtt`, planta(await ruido(page)));
    await page.locator('#vtt-usar').click();
    await page.locator('#cena-nome').fill(nome);
    await page.locator('[data-m="cena-salvar"]').click();
    await expect(cena(page, nome)).toHaveCount(1);
  }
}

test('muitas cenas pesadas cabem no aparelho e voltam com a imagem depois de recarregar', async ({ abrir }) => {
  const p = await abrir();
  await guardarCenas(p, 'Sala A', 'Sala B', 'Sala C', 'Sala D', 'Sala E', 'Sala F', 'Sala G');
  expect(await letrasDasCenas(p)).toBeLessThan(20000);
  await expect.poll(() => letrasSalvas(p)).toBeLessThan(1000000);
  await expect.poll(() => p.evaluate(() => JSON.parse(localStorage.getItem('lumen.v1')).cenas.length)).toBe(7);
  await p.reload();
  await irPara(p, 'montar');
  await cena(p, 'Sala A').locator('[data-cena-usar]').click();
  await expect.poll(async () => (await mapa(p)).fundoNome).toBe('Sala A');
  expect((await mapa(p)).fundo).toMatch(/^data:image/);
});

test('cena guardada por uma versão antiga, com a imagem dentro, continua funcionando', async ({ abrir }) => {
  const fundo = 'data:image/png;base64,' + 'A'.repeat(300000);
  const p = await abrir({ estado: { cenas: [{ id: 'c1', nome: 'Antiga', cfg: { cols: 12, rows: 9, m: 1.5, fundo, fundoNome: 'Antiga', des: [], tokens: [] } }] } });
  await expect.poll(() => letrasDasCenas(p)).toBeLessThan(1000);
  await irPara(p, 'montar');
  await cena(p, 'Antiga').locator('[data-cena-usar]').click();
  await expect.poll(async () => (await mapa(p)).fundo).toBe(fundo);
});

test('na conta: cenas pesadas chegam a outro aparelho, as fichas seguem salvas e apagar libera espaço depois', async ({ abrir }) => {
  const pc = await abrir({ online: true });
  const email = await criarConta(pc, 'Davi');
  await guardarCenas(pc, 'Sala A', 'Sala B', 'Sala C');
  await esperarNuvem(pc, 'Sala C');
  const dados = `users/${await uid(pc)}/dados`;
  const imagens = async () => (await noBanco(pc, 'listar', dados)).docs.filter((d) => d.id.startsWith('img_')).length;
  await expect.poll(imagens).toBe(3);

  const celular = await abrir({ online: true });
  await entrarConta(celular, email);
  await irPara(celular, 'montar');
  await cena(celular, 'Sala B').locator('[data-cena-usar]').click();
  await expect.poll(async () => (await mapa(celular)).fundo?.length ?? 0).toBeGreaterThan(100000);

  await irPara(pc, 'montar');
  await cena(pc, 'Sala A').locator('[data-cena-apagar]').click();
  await cena(pc, 'Sala A').locator('[data-cena-apagar]').click();
  await expect(cena(celular, 'Sala A')).toHaveCount(0);
  // a imagem espera 30 dias, para o caso de outro aparelho trazer a cena de volta
  expect(await imagens()).toBe(3);
  await pc.evaluate(async () => {
    const { estado, mudou } = await import('/js/store.js');
    for (const id of Object.keys(estado.lixo)) estado.lixo[id] -= 31 * 864e5;
    mudou('cenas');
  });
  await expect.poll(imagens).toBe(2);
  await cena(pc, 'Sala B').locator('[data-cena-usar]').click();
  await expect.poll(async () => (await mapa(pc)).fundoNome).toBe('Sala B');
});

// ---------- converter cenas antigas não pode perder a imagem ----------
const ANTIGO = 'data:image/png;base64,' + 'B'.repeat(200000);
const antiga = () => ({ id: 'c1', nome: 'Antiga', cfg: { cols: 12, rows: 9, m: 1.5, fundo: ANTIGO, fundoNome: 'Antiga', des: [], tokens: [] } });
const fundoDaCena = (page) => page.evaluate(async () => (await import('/js/store.js')).estado.cenas[0]?.cfg.fundo);

for (const [caso, estragar] of [
  ['sem espaço para gravar', () => { IDBObjectStore.prototype.put = () => { throw new DOMException('cheio', 'QuotaExceededError'); }; }],
  ['gravação que não confere', () => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { return put.call(this, v.slice(0, 10), k); }; }],
  ['navegador sem banco local', () => { IDBFactory.prototype.open = () => { throw new Error('bloqueado'); }; }],
]) {
  test(`${caso}: a cena antiga fica intacta e continua abrindo`, async ({ abrir }) => {
    const p = await abrir();
    await p.addInitScript(estragar); // a falha já existe quando o app abre
    await p.evaluate((c) => localStorage.setItem('lumen.v1', JSON.stringify({ menuAoAbrir: false, tutorialFicha: false, cenas: [c] })), antiga());
    await p.reload();
    await expect(p.locator('#nome-sistema')).not.toHaveText('…');
    // converte de novo e espera terminar: nada muda na cena
    expect(await p.evaluate(async () => (await import('/js/imagens.js')).separarImagens((await import('/js/store.js')).estado.cenas))).toBe(false);
    expect((await fundoDaCena(p)) === ANTIGO).toBe(true);
    await irPara(p, 'montar');
    await cena(p, 'Antiga').locator('[data-cena-usar]').click();
    await expect.poll(async () => (await mapa(p)).fundo === ANTIGO).toBe(true);
  });
}

test('conta antiga, dois aparelhos convertendo juntos e queda da internet: a imagem nunca some', async ({ abrir }) => {
  const pc = await abrir({ online: true });
  const email = await criarConta(pc, 'Davi');
  await esperarNuvem(pc, 'personagens');
  const dados = `users/${await uid(pc)}/dados`, doc = `${dados}/principal`;
  const naConta = async () => JSON.parse((await noBanco(pc, 'ler', doc)).docs[0].j);
  const velho = JSON.stringify({ ...(await naConta()), cenas: [antiga()] });

  // sem internet, a conversão acontece no aparelho e a conta segue com a imagem dentro
  const celular = await abrir({ online: true });
  await entrarConta(celular, email);
  await expect(celular.locator('.conta-topo')).toContainText('Davi');
  await celular.context().setOffline(true);
  await celular.evaluate(async (c) => {
    const { estado, mudou } = await import('/js/store.js'), { separarImagens } = await import('/js/imagens.js');
    estado.cenas = [c]; await separarImagens(estado.cenas); mudou('cenas');
  }, antiga());
  expect((await noBanco(pc, 'gravar', doc, { j: velho, em: 1 })).ok).toBe(true);
  await celular.waitForTimeout(2500);
  expect((await naConta()).cenas).toHaveLength(1);
  await celular.context().setOffline(false);

  // os dois terminam com a mesma imagem, uma vez só, e a cena da conta aponta para ela
  await expect.poll(async () => (await naConta()).cenas[0].cfg.fundo, { timeout: 30_000 }).toMatch(/^@img:/);
  const imagens = (await noBanco(pc, 'listar', dados)).docs.filter((d) => d.id.startsWith('img_'));
  expect(imagens.map((d) => d.src === ANTIGO)).toEqual([true]);
  expect((await naConta()).faltam).toBeUndefined();
  const outro = await abrir({ online: true });
  await entrarConta(outro, email);
  for (const p of [pc, celular, outro]) {
    await irPara(p, 'montar');
    await cena(p, 'Antiga').locator('[data-cena-usar]').click();
    await expect.poll(async () => (await mapa(p)).fundo).toBe(ANTIGO);
  }
});

test('imagem que o servidor recusa: as fichas são salvas e a imagem fica marcada para subir depois', async ({ abrir }) => {
  const p = await abrir({ online: true });
  await criarConta(p, 'Davi');
  await esperarNuvem(p, 'personagens');
  // grande demais para um documento do Firestore, então o envio é mesmo recusado
  const id = 'recusada', doc = `users/${await uid(p)}/dados/principal`;
  await p.evaluate(async ([id, src]) => {
    const { estado, mudou } = await import('/js/store.js'), { gravarImagem } = await import('/js/imagens.js');
    await gravarImagem(id, src);
    estado.cenas = [{ id: 'c1', nome: 'Pesada', cfg: { cols: 12, rows: 9, m: 1.5, fundo: '@img:' + id, des: [], tokens: [] } }];
    estado.notas = 'fichas salvas mesmo assim';
    mudou('cenas');
  }, [id, 'data:image/png;base64,' + 'D'.repeat(1_100_000)]);
  await esperarNuvem(p, 'fichas salvas mesmo assim');
  const d = JSON.parse((await noBanco(p, 'ler', doc)).docs[0].j);
  expect(d.faltam).toEqual([id]); // não cabe na cena: fica marcada para tentar de novo
});
