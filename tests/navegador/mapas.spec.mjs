// Importar mapas com paredes, portas e luzes (Universal VTT).
import { test, expect, irPara, abrirMesa, mapa, clicarCasa } from './base.mjs';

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
