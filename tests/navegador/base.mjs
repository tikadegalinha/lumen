// Peças comuns dos testes de navegador: abre o Lumen de verdade, sem nunca falar com o Firebase real.
// A configuração do Firebase é trocada antes de chegar ao app e todo endereço de fora é bloqueado.
import { test as base, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

export { expect };

const FIREBASE = new URL('./node_modules/firebase/', import.meta.url);
const GSTATIC = /^https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/(firebase-[a-z-]+\.js)$/;
// projetos "demo-" só existem no emulador: o Firebase recusa qualquer acesso real com esse nome
const CONFIG = { apiKey: 'demo', projectId: 'demo-lumen', authDomain: 'localhost', emulador: '127.0.0.1' };

export const test = base.extend({
  // abrir({ online, estado, url, ...opções da janela }) devolve a página de uma pessoa, com navegador só dela
  abrir: async ({ browser, contextOptions, baseURL, locale, viewport }, use) => {
    const contextos = [], falhas = [];
    await use(async ({ online = false, estado = {}, url = '/', ...opcoes } = {}) => {
      const ctx = await browser.newContext({ ...contextOptions, baseURL, locale, viewport, serviceWorkers: 'block', ...opcoes });
      contextos.push(ctx);
      await ctx.route((u) => !['127.0.0.1', 'localhost'].includes(u.hostname) && u.protocol.startsWith('http'), async (r) => {
        const m = r.request().url().match(GSTATIC);
        if (!m) return r.abort();
        return r.fulfill({ contentType: 'text/javascript', body: await readFile(new URL(m[1], FIREBASE)) });
      });
      await ctx.route('**/js/firebase-config.js', (r) => r.fulfill({
        contentType: 'text/javascript', body: `export default ${online ? JSON.stringify(CONFIG) : 'null'};`,
      }));
      // aparelho já usado antes: sem menu inicial e sem guia. Passe estado: null para a primeira visita.
      if (estado) {
        await ctx.addInitScript((e) => { if (!localStorage.getItem('lumen.v1')) localStorage.setItem('lumen.v1', JSON.stringify(e)); },
          { menuAoAbrir: false, tutorialFicha: false, ...estado });
      }
      const page = await ctx.newPage();
      page.on('pageerror', (e) => falhas.push(e.stack || String(e)));
      await page.goto(url);
      await expect(page.locator('#nome-sistema')).not.toHaveText('…');
      return page;
    });
    await Promise.all(contextos.map((c) => c.close()));
    expect(falhas, 'erros de JavaScript na página').toEqual([]);
  },
});

// Comportamento certo que o app ainda não tem. Fica fora da conta até a correção entrar;
// aí troque "pendente(" por "test(". PENDENTES=1 roda estes também.
export const pendente = process.env.PENDENTES ? test : test.fixme;

// ---------- ações na tela ----------

// vai para uma aba mesmo quando ela está recolhida
export const irPara = (page, aba) => page.locator(`.abas [data-aba="${aba}"]`).evaluate((b) => b.click());

export async function falar(page, texto) {
  await irPara(page, 'chat');
  await page.locator('#chat-texto').fill(texto);
  await page.locator('#chat-texto').press('Enter');
}

export async function novoPersonagem(page, nome) {
  await irPara(page, 'personagens');
  await page.locator('#btn-novo-personagem').click();
  await page.locator('#ficha-nome').fill(nome);
  await page.locator('#ficha-nome').press('Tab');
  await expect(page.locator('#lista-personagens')).toContainText(nome);
  await page.locator('#ficha [data-fechar]').click();
}

export const naLista = (page, nome) => page.locator('#lista-personagens li', { hasText: nome });
export const porNoMapa = async (page, nome) => { await irPara(page, 'personagens'); await naLista(page, nome).locator('[data-na-mesa]').click(); };

// põe no mapa uma criatura do manual do sistema em uso
export async function porCriatura(page, nome) {
  await irPara(page, 'compendio');
  await page.locator('#busca-compendio').fill(nome);
  const item = page.locator('.comp-item', { hasText: nome }).first();
  await item.locator('summary').click();
  await item.locator('[data-comp-token]').click();
  await page.locator('.janela [data-arq]').first().click();
  await expect(page.locator('#painel-token [data-tkc="nome"]')).toHaveValue(nome);
}

// o mapa é desenhado num canvas: o que está nele vem do estado do próprio app
export const mapa = (page) => page.evaluate(async () => (await import('/js/store.js')).estado.mesa);
export const token = async (page, nome) => (await mapa(page)).tokens.find((t) => t.nome === nome);
export const posicao = async (page, nome) => { const t = await token(page, nome); return t && [t.x, t.y]; };

// clica no meio de uma casa do mapa, com o mapa inteiro na tela
export async function clicarCasa(page, [x, y]) {
  const fechar = page.locator('#painel-token [data-tk="fechar"]'); // o painel pode cobrir a casa
  if (await fechar.isVisible()) await fechar.click();
  await page.locator('#btn-enquadrar').click();
  const { cols, rows } = await mapa(page), r = await page.locator('#mapa').boundingBox();
  const z = Math.max(14, Math.min(120, (r.width - 40) / cols, (r.height - 40) / rows));
  await page.mouse.click(r.x + (r.width - cols * z) / 2 + (x + 0.5) * z, r.y + (r.height - rows * z) / 2 + (y + 0.5) * z);
}

// ---------- mesas online (só com os emuladores ligados) ----------

const SENHA = 'segredo-de-teste';
let n = 0;
export const novoEmail = (nome) => `${nome.toLowerCase()}-${process.pid}-${Date.now()}-${n++}@exemplo.test`;

export async function criarConta(page, nome, email = novoEmail(nome)) {
  await irPara(page, 'online');
  await page.locator('#on-email').fill(email);
  await page.locator('#on-senha').fill(SENHA);
  await page.locator('#on-nome').fill(nome);
  await page.locator('[data-on="criar"]').click();
  await expect(page.locator('.conta-topo b')).toHaveText(nome);
  return email;
}

export async function entrarConta(page, email, senha = SENHA) {
  await irPara(page, 'online');
  await page.locator('#on-email').fill(email);
  await page.locator('#on-senha').fill(senha);
  await page.locator('#form-login [type="submit"]').click();
}

export async function criarMesa(page, nome) {
  await irPara(page, 'online');
  await page.locator('#on-nome-mesa').fill(nome);
  await page.locator('#form-criar button').click();
  await expect(page.locator('#selo-online')).toContainText(nome);
  return (await page.locator('.mesa-online .codigo').innerText()).trim();
}

export async function entrarMesa(page, codigo) {
  await irPara(page, 'online');
  await page.locator('#on-codigo').fill(codigo);
  await page.locator('#form-entrar button').click();
  await expect(page.locator('.mesa-online .codigo')).toHaveText(codigo);
}

export const uid = (page) => page.evaluate(async () => (await import('/js/nuvem.js')).NUVEM.user.uid);

// abre uma mesa com um mestre e os jogadores pedidos, cada um no próprio navegador
export async function abrirMesa(abrir, ...jogadores) {
  const mestre = await abrir({ online: true });
  await criarConta(mestre, 'Mestra');
  await irPara(mestre, 'montar');
  await mestre.locator('[data-cfg="cols"]').fill('21'); // marca o mapa desta mesa
  await mestre.locator('[data-cfg="cols"]').press('Tab');
  const codigo = await criarMesa(mestre, 'Mesa de teste');
  const pessoas = await Promise.all(jogadores.map(async (nome) => {
    const p = await abrir({ online: true });
    await criarConta(p, nome);
    await entrarMesa(p, codigo);
    await expect.poll(async () => (await mapa(p)).cols, { message: 'mapa da mesa chegou' }).toBe(21);
    return p;
  }));
  return { mestre, codigo, pessoas };
}

// Fala direto com o banco usando o login da página, como faria alguém mal-intencionado.
// Devolve { ok, docs } ou { erro }. "caminho" com número par de partes é documento; ímpar, coleção.
export const noBanco = (page, op, caminho, dados = null, filtro = null) => page.evaluate(async ([op, caminho, dados, filtro]) => {
  const F = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js');
  const db = F.getFirestore();
  try {
    if (op === 'listar') {
      const col = F.collection(db, caminho);
      const q = await F.getDocsFromServer(filtro ? F.query(col, F.where(...filtro)) : col);
      return { ok: true, docs: q.docs.map((d) => ({ id: d.id, ...d.data() })) };
    }
    const ref = F.doc(db, caminho);
    if (op === 'ler') { const d = await F.getDocFromServer(ref); return { ok: true, docs: d.exists() ? [d.data()] : [] }; }
    if (op === 'gravar') await F.setDoc(ref, dados);
    if (op === 'mudar') await F.updateDoc(ref, dados);
    if (op === 'apagar') await F.deleteDoc(ref);
    return { ok: true };
  } catch (e) { return { erro: e.code || String(e) }; }
}, [op, caminho, dados, filtro]);

// espera os dados da conta chegarem à nuvem (o app junta as mudanças por alguns instantes antes de gravar)
export const esperarNuvem = async (page, texto) => {
  const dados = `users/${await uid(page)}/dados/principal`;
  await expect.poll(async () => JSON.stringify((await noBanco(page, 'ler', dados)).docs), { message: `"${texto}" salvo na conta` }).toContain(texto);
};
