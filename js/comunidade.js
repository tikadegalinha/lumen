// Lumen: canal de sugestões e galeria de sistemas da comunidade.
// Os dois usam o GitHub do Lumen: a pessoa envia por lá, com a conta dela, e o dono do Lumen aprova.
// O app só lê a pasta galeria/ do próprio site, onde só entra o que foi aprovado.
import { estado } from './store.js';
import { janela } from './biblioteca.js';
import { conferirParaGaleria, MAX_BYTES, RE_ID_PACOTE } from './galeria-regras.js';

const REPO = 'https://github.com/tikadegalinha/lumen';
const MAX_IMPORTADOS = 700000; // a conta guarda até 900 mil letras, somando fichas, cenas e pacotes
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const topo = (titulo) => `<div class="janela-topo"><h2>${titulo}</h2><button data-fechar-janela aria-label="Fechar">✕</button></div>`;

export const linkEnvio = (modelo, campos = {}) => `${REPO}/issues/new?${new URLSearchParams({ template: `${modelo}.yml`, ...campos })}`;

// Só o que ajuda a achar um erro: nada de nome, conta, mesa ou ficha.
export function resumoAparelho(ua, largura, altura) {
  const nav = [['Edg/', 'Edge'], ['OPR/', 'Opera'], ['SamsungBrowser/', 'Samsung Internet'], ['Firefox/', 'Firefox'], ['FxiOS/', 'Firefox'], ['Electron/', 'App de Windows'], ['CriOS/', 'Chrome'], ['Chrome/', 'Chrome'], ['Version/', 'Safari']].find(([k]) => ua.includes(k));
  const versao = nav && ua.split(nav[0])[1].match(/^\d+/)?.[0];
  const so = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone ou iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'outro sistema';
  return `${nav ? `${nav[1]} ${versao || ''}`.trim() : 'Outro navegador'}, ${so}, tela ${largura}×${altura}`;
}

export function iniciarComunidade(D) {
  // D: { avisar, baixar(nome, texto), embutido(id), instalar(pacote), pacoteAtivo() }

  // ---------- sugestões e erros ----------
  function abrirSugestoes() {
    const versao = document.querySelector('.menu-versao')?.textContent.replace('Versão ', '') || '';
    const pac = D.pacoteAtivo();
    // o nome de um pacote particular não sai do aparelho
    const onde = [`Lumen ${versao}`, resumoAparelho(navigator.userAgent, innerWidth, innerHeight), pac ? `sistema: ${pac._embutido || pac._galeria ? pac.nome : 'pacote importado'}` : ''].filter(Boolean).join('; ');
    let tipo = 'ideia';
    const j = janela(`${topo('Sugestões e erros')}
      <div class="chips"><button class="chip" data-sug="ideia">Pedir uma novidade</button><button class="chip" data-sug="erro">Relatar um erro</button></div>
      <label class="rot"><span id="sug-rotulo"></span><textarea id="sug-texto" rows="6" maxlength="1500"></textarea></label>
      <p class="ajuda" id="sug-onde"></p>
      <p class="ajuda">O envio termina no GitHub, com uma conta gratuita (dá para entrar com o Google). A mensagem fica pública: não escreva e-mail, telefone nem senha.</p>
      <div class="linha-acoes"><a id="sug-enviar" class="botao primario" target="_blank" rel="noopener">Continuar no GitHub</a>
        <a id="sug-lista" class="botao" target="_blank" rel="noopener"></a></div>`, { largura: 560 });
    const q = (s) => j.el.querySelector(s);
    const render = () => {
      j.el.querySelectorAll('[data-sug]').forEach(b => { b.classList.toggle('ligado', b.dataset.sug === tipo); b.setAttribute('aria-pressed', b.dataset.sug === tipo); });
      const erro = tipo === 'erro';
      q('#sug-rotulo').textContent = erro ? 'O que você fez e o que deu errado?' : 'O que você gostaria de ter no Lumen?';
      q('#sug-texto').placeholder = erro ? 'Ex.: toquei em Começar combate e a lista ficou vazia.' : 'Ex.: queria salvar minhas rolagens favoritas.';
      q('#sug-onde').textContent = erro ? `Vai junto, para ajudar a achar o erro: ${onde}.` : '';
      q('#sug-enviar').href = linkEnvio(tipo, { texto: q('#sug-texto').value.trim(), ...(erro ? { onde } : {}) });
      q('#sug-lista').textContent = erro ? 'Ver erros já relatados' : 'Ver e votar nas ideias';
      q('#sug-lista').href = `${REPO}/issues?${new URLSearchParams({ q: `is:issue is:open label:${tipo} sort:reactions-+1-desc` })}`;
    };
    j.el.addEventListener('click', (e) => { const b = e.target.closest('[data-sug]'); if (b) { tipo = b.dataset.sug; render(); } });
    q('#sug-texto').addEventListener('input', render);
    render();
    q('#sug-texto').focus();
  }

  // ---------- galeria ----------
  const instalado = (id) => estado.pacotesImportados.find(p => p.id === id);

  async function abrirGaleria() {
    const j = janela(`${topo('Galeria de sistemas')}
      <p class="ajuda">Sistemas criados por jogadores e aprovados antes de aparecer aqui. Cada um segue a licença do seu autor.</p>
      <input class="busca" id="gal-q" placeholder="Buscar por nome, autor ou descrição" hidden>
      <div id="gal-lista" class="gal-lista" aria-live="polite"><p class="ajuda">Carregando…</p></div>
      <div class="linha-acoes"><button class="primario" id="gal-compartilhar">Compartilhar o meu sistema</button></div>`, { largura: 760 });
    const q = (s) => j.el.querySelector(s);
    let L = null;
    const render = () => {
      if (!L) return;
      const busca = semAcento(q('#gal-q').value).trim();
      const achados = L.filter(g => !busca || semAcento([g.nome, g.autor, g.descricao].join(' ')).includes(busca));
      q('#gal-lista').innerHTML = achados.map(g => {
        const meu = instalado(g.id), daGaleria = meu?._galeria;
        const acao = !meu ? 'Instalar' : !daGaleria ? 'Trocar pelo da galeria' : meu.versao !== g.versao ? 'Atualizar' : '';
        return `<article class="bloco gal-item"><div class="linha-topo"><b class="nome">${esc(g.nome)} <small>v${esc(g.versao)}</small></b>
            ${acao ? `<button ${meu ? '' : 'class="primario"'} data-gal="${esc(g.id)}">${acao}</button>` : '<small>instalado ✓</small>'}</div>
          <p>${esc(g.descricao)}</p>
          <p class="ajuda">Por ${esc(g.autor)}${g.manual ? ` · ${Number(g.manual)} ${Number(g.manual) === 1 ? 'verbete' : 'verbetes'} no manual` : ''}</p>
          <details class="ajuda"><summary>Licença</summary><p>${esc(g.licenca)}</p>
            <a target="_blank" rel="noopener" href="${esc(linkEnvio('erro', { title: `Galeria: ${g.nome}`, onde: `Galeria, sistema ${g.id} ${g.versao}` }))}">Relatar um problema com este sistema</a></details></article>`;
      }).join('') || `<p class="ajuda">${L.length ? 'Nada encontrado.' : 'A galeria acabou de abrir e ainda está vazia. O primeiro sistema pode ser o seu.'}</p>`;
    };
    q('#gal-q').addEventListener('input', render);
    q('#gal-compartilhar').addEventListener('click', () => { j.fechar(); abrirCompartilhar(); });
    q('#gal-lista').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-gal]'); if (!b) return;
      const g = L.find(x => x.id === b.dataset.gal), meu = instalado(g.id);
      // um pacote com o mesmo id pode ter mudanças da própria pessoa: o primeiro toque avisa
      if (meu && !meu._galeria && !b.dataset.confirmando) { b.dataset.confirmando = '1'; b.textContent = 'Apaga o seu. Toque de novo para trocar'; return; }
      b.disabled = true;
      try { await instalar(g); D.avisar(`${g.nome} instalado`); }
      catch (er) { D.avisar(er.message); }
      render();
    });
    try {
      const r = await fetch('galeria/galeria.json');
      if (!r.ok) throw new Error(String(r.status));
      L = (await r.json()).filter(g => RE_ID_PACOTE.test(g.id));
      q('#gal-q').hidden = L.length < 6;
      render();
    } catch { q('#gal-lista').innerHTML = '<p class="ajuda">Não consegui abrir a galeria. Confira a internet e tente de novo.</p>'; }
  }

  async function instalar(g) {
    let texto;
    try {
      const r = await fetch(`galeria/pacotes/${g.id}.json`);
      if (!r.ok) throw new Error(String(r.status));
      texto = await r.text();
    } catch { throw new Error('Não consegui baixar. Confira a internet e tente de novo'); }
    let p = null;
    try { p = JSON.parse(texto); } catch { /* cai na conferência abaixo */ }
    if (p?.id !== g.id || D.embutido(g.id) || !conferirParaGaleria(p).ok) throw new Error('Este sistema está com defeito e não foi instalado');
    const outros = estado.pacotesImportados.filter(x => x.id !== p.id);
    if (JSON.stringify(outros).length + JSON.stringify(p).length > MAX_IMPORTADOS) throw new Error('Sem espaço: tire um pacote importado antes');
    p._galeria = true;
    D.instalar(p);
  }

  // ---------- compartilhar ----------
  function abrirCompartilhar() {
    const meus = estado.pacotesImportados.filter(p => !p._galeria);
    const j = janela(`${topo('Compartilhar o meu sistema')}
      ${meus.length ? `<label class="rot">Qual sistema?<select id="comp-qual">${meus.map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></label>
      <div id="comp-resultado"></div>`
        : '<p>Você ainda não tem um sistema seu neste aparelho. Na aba Pacotes, use <b>Exportar o atual</b> para ter um modelo, mude o que quiser (troque também o <b>id</b>) e use <b>Importar pacote</b>. Depois volte aqui.</p>'}
      <p class="ajuda">Envie só o que você criou ou o que a licença deixa compartilhar. Não copie textos de livros comerciais.</p>`, { largura: 560 });
    const qual = j.el.querySelector('#comp-qual');
    if (!qual) return;
    const pacote = () => meus.find(p => p.id === qual.value);
    const texto = () => JSON.stringify(pacote(), null, 1);
    const render = () => {
      const p = pacote(), r = conferirParaGaleria(p);
      if (new Blob([texto()]).size > MAX_BYTES) r.erros.push(`O arquivo passa de ${MAX_BYTES / 1024} KB`);
      j.el.querySelector('#comp-resultado').innerHTML = r.erros.length
        ? `<div class="validacao ruim"><strong>Falta acertar no arquivo:</strong><ul>${r.erros.slice(0, 12).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`
        : `<div class="validacao ok">Tudo certo com o arquivo.</div>
          <ol class="gal-passos"><li><button data-baixar>Baixar ${esc(p.id)}.json</button></li>
            <li><a class="botao primario" target="_blank" rel="noopener" href="${esc(linkEnvio('sistema', { title: `Sistema: ${p.nome}` }))}">Abrir o envio no GitHub</a> e anexar o arquivo. Precisa de uma conta gratuita.</li>
            <li>Esperar a aprovação. O aviso chega pelo GitHub.</li></ol>`;
    };
    qual.addEventListener('change', render);
    j.el.addEventListener('click', (e) => { if (e.target.closest('[data-baixar]')) D.baixar(`${pacote().id}.json`, texto()); });
    render();
  }

  return { abrirSugestoes, abrirGaleria };
}
