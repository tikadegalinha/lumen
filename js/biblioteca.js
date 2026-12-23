// Lumen: biblioteca de mapas prontos e de imagens para tokens.
// Os mapas e as ilustrações foram feitos pelo autor do Lumen (com IA).
// Os ícones em SVG são do game-icons.net (CC BY 3.0); o autor de cada um aparece no crédito.

let mapas = null, imagens = null;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export async function carregarMapas() {
  if (!mapas) mapas = await (await fetch('biblioteca/mapas.json')).json();
  return mapas;
}
export async function carregarImagens() {
  if (!imagens) imagens = await (await fetch('biblioteca/biblioteca.json')).json();
  return imagens;
}

// Janela simples reaproveitável.
export function janela(html, { largura = 760, aoFechar } = {}) {
  const fundo = document.createElement('div');
  fundo.className = 'janela-fundo';
  fundo.innerHTML = `<div class="janela" role="dialog" aria-modal="true" style="max-width:${largura}px">${html}</div>`;
  const fechar = () => { fundo.remove(); document.removeEventListener('keydown', tecla); aoFechar?.(); };
  const tecla = (e) => { if (e.key === 'Escape') fechar(); };
  fundo.addEventListener('click', (e) => { if (e.target === fundo || e.target.closest('[data-fechar-janela]')) fechar(); });
  document.addEventListener('keydown', tecla);
  document.body.appendChild(fundo);
  return { el: fundo.firstElementChild, fechar };
}

// Escolher um mapa pronto. Chama escolher({arquivo, nome, cols, rows}).
export async function escolherMapa(escolher) {
  const L = await carregarMapas();
  const cats = [...new Set(L.map(m => m.cat))];
  let cat = 'Todos';
  const j = janela(`<div class="janela-topo"><h2>Mapas prontos</h2><button data-fechar-janela aria-label="Fechar">✕</button></div>
    <div class="chips" id="bib-cats"></div><div class="bib-grade mapas" id="bib-lista"></div>`, { largura: 980 });
  const render = () => {
    j.el.querySelector('#bib-cats').innerHTML = ['Todos', ...cats].map(c => `<button class="chip ${c === cat ? 'ligado' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
    j.el.querySelector('#bib-lista').innerHTML = L.filter(m => cat === 'Todos' || m.cat === cat).map(m => `
      <button class="bib-item" data-arq="${esc(m.arquivo)}"><img loading="lazy" src="biblioteca/miniaturas/${esc(m.arquivo)}" alt=""><span>${esc(m.nome)}</span></button>`).join('');
  };
  j.el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-cat]'); if (c) { cat = c.dataset.cat; render(); return; }
    const b = e.target.closest('[data-arq]');
    if (b) { const m = L.find(x => x.arquivo === b.dataset.arq); j.fechar(); escolher({ ...m, arquivo: 'biblioteca/' + m.arquivo }); }
  });
  render();
}

// Escolher uma imagem para token. Chama escolher(src).
export async function escolherImagem(escolher, { busca = '', enviarPropria = true } = {}) {
  const L = await carregarImagens();
  const cats = [...new Set(L.map(m => m.cat))];
  let cat = 'Todas', tipo = 'Todas', q = busca;
  // nome sem imagem parecida (ex.: monstro com nome em inglês): mostra tudo em vez de "nada encontrado"
  if (q && !L.some(m => semAcento([m.nome, m.desc, ...(m.tags || [])].join(' ')).includes(semAcento(q).trim()))) q = '';
  const j = janela(`<div class="janela-topo"><h2>Imagem do token</h2><button data-fechar-janela aria-label="Fechar">✕</button></div>
    <div class="linha-acoes"><input class="busca" id="bib-q" placeholder="Buscar: lobo, mago, dragão…" value="${esc(q)}" style="flex:1">
    ${enviarPropria ? '<button id="bib-propria">Usar imagem minha</button><input type="file" id="bib-arq" accept="image/*" hidden>' : ''}</div>
    <div class="chips" id="bib-cats"></div><div class="chips" id="bib-tipos"></div>
    <div class="bib-grade" id="bib-lista"></div>
    <p class="ajuda">Ícones: <a href="https://game-icons.net" target="_blank" rel="noopener">game-icons.net</a> (CC BY 3.0). Ilustrações e mapas: Lumen.</p>`, { largura: 980 });
  const render = () => {
    j.el.querySelector('#bib-cats').innerHTML = ['Todas', ...cats].map(c => `<button class="chip ${c === cat ? 'ligado' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
    j.el.querySelector('#bib-tipos').innerHTML = ['Todas', 'Ilustrações', 'Ícones'].map(c => `<button class="chip ${c === tipo ? 'ligado' : ''}" data-tipo="${c}">${c}</button>`).join('');
    const qq = semAcento(q).trim();
    const lista = L.filter(m => (cat === 'Todas' || m.cat === cat) &&
      (tipo === 'Todas' || (tipo === 'Ícones') === m.arquivo.endsWith('.svg')) &&
      (!qq || semAcento([m.nome, m.desc, ...(m.tags || [])].join(' ')).includes(qq)));
    j.el.querySelector('#bib-lista').innerHTML = lista.slice(0, 240).map(m => `
      <button class="bib-item retrato" data-arq="${esc(m.arquivo)}" title="${esc(m.desc || m.nome)}${m.autor ? ' · ícone de ' + esc(m.autor) : ''}">
        <img loading="lazy" src="biblioteca/${esc(m.arquivo)}" alt=""><span>${esc(m.nome)}</span></button>`).join('') ||
      '<p class="ajuda">Nada encontrado.</p>';
  };
  j.el.addEventListener('input', (e) => { if (e.target.id === 'bib-q') { q = e.target.value; render(); } });
  j.el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-cat]'); if (c) { cat = c.dataset.cat; render(); return; }
    const t = e.target.closest('[data-tipo]'); if (t) { tipo = t.dataset.tipo; render(); return; }
    if (e.target.id === 'bib-propria') { j.el.querySelector('#bib-arq').click(); return; }
    const b = e.target.closest('[data-arq]');
    if (b) { j.fechar(); escolher('biblioteca/' + b.dataset.arq); }
  });
  j.el.addEventListener('change', async (e) => {
    if (e.target.id !== 'bib-arq' || !e.target.files[0]) return;
    const src = await reduzirImagem(e.target.files[0], 256, 'image/jpeg', 0.85);
    j.fechar(); escolher(src);
  });
  render();
  setTimeout(() => j.el.querySelector('#bib-q')?.focus(), 30);
}

// Imagem de fundo do mapa. Nas mesas online ela ocupa um documento do Firestore, que aceita até 1 MB.
export async function imagemDeFundo(arquivo, limite = 900000) {
  let src = '';
  for (const [maior, q] of [[2000, 0.8], [2000, 0.65], [1700, 0.65], [1400, 0.6], [1100, 0.55]]) {
    src = await reduzirImagem(arquivo, maior, 'image/jpeg', q);
    if (src.length <= limite) break;
  }
  return src;
}

// Reduz uma imagem enviada para caber no armazenamento (e, depois, na nuvem).
export async function reduzirImagem(arquivo, maior, tipo = 'image/jpeg', qualidade = 0.82) {
  const url = URL.createObjectURL(arquivo);
  const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = url; });
  const k = Math.min(1, maior / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return c.toDataURL(tipo, qualidade);
}
