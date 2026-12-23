// Lumen: tela inicial (continuar, últimas fichas, mapa novo, manuais, fichas, mesas online e livros em PDF do próprio aparelho).
import { estado, mudou } from './store.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- livros em PDF: ficam só neste aparelho (IndexedDB), nunca vão para a nuvem ----------
const BANCO = 'lumen-livros';
function abrirBanco() {
  return new Promise((ok, erro) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('livros', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error);
  });
}
async function tx(modo, f) {
  const db = await abrirBanco();
  return new Promise((ok, erro) => { const t = db.transaction('livros', modo); const st = t.objectStore('livros'); const r = f(st); t.oncomplete = () => ok(r?.result); t.onerror = () => erro(t.error); });
}
const listarLivros = () => tx('readonly', st => st.getAll());
const guardarLivro = (l) => tx('readwrite', st => st.put(l));
const apagarLivro = (id) => tx('readwrite', st => st.delete(id));

export function iniciarMenu(D) {
  // D: { abrirFicha(id), pacotes(), usarPacote(id), irParaAba(nome), novoMapa(pronto), abrirDemo(), abrirGaleria(), abrirSugestoes(), avisar }
  const el = $('#menu-inicial'), det = $('#menu-detalhe');
  if (estado.menuAoAbrir === undefined) estado.menuAoAbrir = true;
  $('#menu-ao-abrir').checked = estado.menuAoAbrir;
  $('#menu-ao-abrir').addEventListener('change', (e) => { estado.menuAoAbrir = e.target.checked; mudou('menu'); });

  // nos apps instalados não há o que baixar de novo: eles abrem o site, e o botão Atualizar basta
  const instalado = /Electron\//.test(navigator.userAgent) || !!window.Capacitor?.isNativePlatform?.();
  $('#menu-baixar').hidden = instalado || !location.protocol.startsWith('http');

  function renderFichas() {
    const fichas = estado.personagens.filter(p => !p.demo).slice(-4).reverse();
    $('#menu-fichas').hidden = !fichas.length;
    $('#menu-fichas').innerHTML = `<h2>Suas fichas</h2><div>${fichas.map(p => `<button data-abrir-ficha="${esc(p.id)}">
      ${p.retrato ? `<img src="${esc(p.retrato)}" alt="">` : `<i aria-hidden="true">${esc([...(p.nome || '?')][0].toUpperCase())}</i>`}<span>${esc(p.nome || 'Sem nome')}</span></button>`).join('')}</div>`;
  }

  function abrir() {
    $('#menu-ola').textContent = estado.jogador ? `Olá, ${estado.jogador}! O que vamos jogar hoje?` : 'Mesa virtual para qualquer sistema';
    renderFichas();
    const n = estado.mesa?.tokens?.length || 0;
    $('#menu-mesa-atual').textContent = `${estado.mesa?.fundoNome || 'Mapa atual'} · ${n} ${n === 1 ? 'token' : 'tokens'}`;
    // quem é novo e ainda não pôs nada no mapa: a demonstração vem primeiro e em destaque
    const novato = !!estado.comeco && !estado.demo && !n && !estado.mesa?.fundo;
    const demo = $('[data-menu="demo"]'), continuar = $('[data-menu="continuar"]');
    demo.classList.toggle('primario', novato); continuar.classList.toggle('primario', !novato);
    demo.style.order = novato ? -1 : '';
    $('#menu-continuar').textContent = novato ? 'Mesa vazia' : 'Continuar a mesa';
    if (novato) $('#menu-mesa-atual').textContent = 'Montar do seu jeito';
    det.innerHTML = ''; el.hidden = false;
  }
  const fechar = () => { el.hidden = true; };
  $('#btn-menu').addEventListener('click', abrir);
  el.addEventListener('click', async (e) => {
    if (e.target === el) { fechar(); return; }
    const b = e.target.closest('button'); if (!b) return;
    const m = b.dataset.menu, d = b.dataset;
    if (m === 'continuar') fechar();
    if (m === 'demo') { fechar(); D.abrirDemo(); }
    if (m === 'mapa-novo') det.innerHTML = `<div class="menu-linha"><b>Mapa novo</b><button data-novo="branco">Em branco</button><button class="primario" data-novo="pronto">Escolher mapa pronto</button></div>
      <p class="ajuda">O mapa atual fica guardado em Mapa › Cenas, se tiver alguma coisa nele.</p>`;
    if (d.abrirFicha) { fechar(); D.abrirFicha(d.abrirFicha); }
    if (d.novo) { fechar(); D.irParaAba('montar'); D.novoMapa(d.novo === 'pronto'); }
    if (m === 'manuais') det.innerHTML = `<div class="menu-sistemas">${D.pacotes().map(p => `<button data-manual="${esc(p.id)}"><b>${esc(p.nome)}</b><small>${esc(p.licenca || '')}</small></button>`).join('')}</div>`;
    if (d.manual) { D.usarPacote(d.manual); D.irParaAba('compendio'); fechar(); }
    if (m === 'fichas') { D.irParaAba('personagens'); fechar(); }
    if (m === 'online') { D.irParaAba('online'); fechar(); }
    if (m === 'galeria') { fechar(); D.abrirGaleria(); }
    if (m === 'sugestoes') { fechar(); D.abrirSugestoes(); }
    if (m === 'livros') renderLivros();
    if (d.livroAbrir) {
      const l = (await listarLivros()).find(x => x.id === d.livroAbrir);
      if (l) window.open(URL.createObjectURL(new Blob([l.dados], { type: 'application/pdf' })), '_blank');
    }
    if (d.livroApagar) { await apagarLivro(d.livroApagar); renderLivros(); }
    if (d.livroAdd !== undefined) $('#arquivo-livro').click();
  });
  $('#arquivo-livro').addEventListener('change', async (e) => {
    const arqs = [...e.target.files]; e.target.value = '';
    for (const a of arqs) {
      try { await guardarLivro({ id: a.name + ':' + a.size, nome: a.name.replace(/\.pdf$/i, ''), tamanho: a.size, dados: await a.arrayBuffer() }); }
      catch (er) { D.avisar('Não coube no aparelho: ' + a.name); }
    }
    renderLivros();
  });
  async function renderLivros() {
    let ls = [];
    try { ls = await listarLivros(); } catch { /* sem IndexedDB */ }
    det.innerHTML = `<div class="menu-livros">
      ${ls.map(l => `<div class="menu-linha"><span>${esc(l.nome)} <small>${(l.tamanho / 1048576).toFixed(1)} MB</small></span>
        <button class="primario" data-livro-abrir="${esc(l.id)}">Abrir</button><button class="perigo" data-livro-apagar="${esc(l.id)}" title="Tirar deste aparelho">✕</button></div>`).join('') || '<p class="ajuda">Nenhum livro guardado ainda.</p>'}
      <div class="linha-acoes"><button data-livro-add>Adicionar PDF do aparelho</button></div>
      <p class="ajuda">Os PDFs ficam guardados só neste aparelho e não vão para a nuvem, para a mesa nem para outras pessoas.</p></div>`;
  }
  if (estado.menuAoAbrir && !new URLSearchParams(location.search).get('mesa')) abrir();
  return { abrir, fechar };
}
