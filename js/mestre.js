// Lumen: ferramentas do mestre — bestiário, encontros, tabelas aleatórias e aventuras.
import { estado, mudou, novoId } from './store.js';
import { rolar } from './dice.js';
import { codificar } from './dados3d.js';
import { escolherImagem, janela } from './biblioteca.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sorteio = (L) => L[Math.floor(Math.random() * L.length)];

// Tabelas de exemplo (conteúdo original do Lumen).
const TABELAS_PADRAO = [
  { id: 'tb_clima', nome: 'Clima do dia', dado: '1d6', itens: ['Céu limpo e vento fresco', 'Nublado e abafado', 'Garoa fina o dia todo', 'Chuva forte com trovões', 'Neblina densa até o meio-dia', 'Calor seco e poeira no ar'] },
  { id: 'tb_rumor', nome: 'Rumor na taverna', dado: '1d8', itens: ['Uma caravana sumiu na estrada do norte', 'O ferreiro anda comprando prata demais', 'Luzes azuis aparecem no cemitério à meia-noite', 'Um nobre paga bem por quem achar o anel da filha', 'O poço da praça ficou salgado de um dia para o outro', 'Lobos foram vistos andando em pé', 'O velho mapa da ruína tem uma página faltando', 'A guarda está procurando alguém com uma tatuagem de corvo'] },
  { id: 'tb_tesouro', nome: 'Tesouro pequeno', dado: '1d6', itens: ['Bolsa com 2d6 moedas de prata', 'Anel de cobre com uma pedra rachada', 'Frasco de óleo perfumado', 'Mapa rasgado de uma mina', 'Adaga com cabo de osso entalhado', 'Chave de ferro sem fechadura conhecida'] },
  { id: 'tb_complica', nome: 'Complicação', dado: '1d6', itens: ['Um aliado muda de lado', 'Chega reforço inimigo', 'O chão cede ou a ponte quebra', 'Um inocente fica no meio da luta', 'O tempo está acabando', 'O objetivo não era o que parecia'] },
];

// Geradores de aventura (conteúdo original do Lumen).
const AV = {
  gancho: ['Um mensageiro chega ferido com uma carta lacrada', 'A vila oferece recompensa por um desaparecido', 'Um velho conhecido pede ajuda em segredo', 'Um mapa antigo aparece entre os pertences de um morto', 'Um sino toca sozinho na torre abandonada', 'A colheita apodreceu numa só noite'],
  objetivo: ['resgatar alguém antes do amanhecer', 'recuperar um objeto roubado', 'descobrir quem está por trás dos ataques', 'escoltar uma carga até a cidade vizinha', 'selar uma passagem que nunca deveria ter sido aberta', 'provar a inocência de um acusado'],
  local: ['uma mina abandonada', 'as ruínas de um templo', 'o porão de uma taverna', 'uma floresta de árvores mortas', 'um forte na fronteira', 'uma ilha no meio do lago', 'os esgotos da cidade'],
  vilao: ['um mercador que deve a gente perigosa', 'uma seita que quer acordar algo antigo', 'um capitão da guarda corrupto', 'uma criatura que só quer voltar para casa', 'um herdeiro ressentido', 'um mago que perdeu o controle do próprio feitiço'],
  complicacao: ['o vilão tem um refém', 'a estrada principal está bloqueada', 'um dos heróis é reconhecido como procurado', 'o tempo vira e fica perigoso viajar', 'um rival quer a mesma recompensa', 'a pista leva a um amigo'],
  reviravolta: ['quem contratou o grupo é o verdadeiro culpado', 'o "monstro" estava protegendo algo', 'o objeto roubado é falso', 'o desaparecido fugiu por vontade própria', 'o vilão está sendo chantageado', 'há dois grupos atrás da mesma coisa'],
  tesouro: ['uma arma com nome gravado', 'um livro com anotações de um sábio', 'um cavalo de raça e sua sela', 'o favor de alguém importante', 'moedas antigas de um reino que não existe mais', 'uma chave para o próximo capítulo'],
};

export function iniciarMestre(D) {
  // D: { postar, avisar, pacoteAtivo, mapa }
  const M = estado.mestre ||= {};
  M.bestiario ||= [];
  M.encontros ||= [];
  M.tabelas ||= JSON.parse(JSON.stringify(TABELAS_PADRAO));
  M.aventuras ||= [];
  let secao = 'bestiario';

  function render() {
    const el = $('#aba-mestre');
    const abas = [['bestiario', 'Bestiário'], ['encontros', 'Encontros'], ['tabelas', 'Tabelas'], ['aventuras', 'Aventuras']];
    el.innerHTML = `<div class="chips">${abas.map(([k, l]) => `<button class="chip ${secao === k ? 'ligado' : ''}" data-secao="${k}">${l}</button>`).join('')}</div>
      ${({ bestiario: htmlBestiario, encontros: htmlEncontros, tabelas: htmlTabelas, aventuras: htmlAventuras })[secao]()}`;
  }

  // ---------- bestiário ----------
  function htmlBestiario() {
    const monstrosPacote = D.pacoteAtivo()?.compendio?.monstros || [];
    return `<section class="bloco"><h3>Suas criaturas</h3>
      <div class="linha-acoes"><button class="primario" data-b="nova">+ Nova criatura</button>
        ${monstrosPacote.length ? `<select data-b-copiar><option value="">Copiar do manual…</option>${monstrosPacote.map(m => `<option value="${esc(m.id || m.nome)}">${esc(m.nome)}</option>`).join('')}</select>` : ''}</div>
      <ul class="lista">${M.bestiario.map(c => `<li>
        ${c.img ? `<img class="mini" src="${esc(c.img)}" alt="">` : ''}
        <span class="nome">${esc(c.nome)}<span class="sub">Vida ${esc(c.vida || '–')} · Defesa ${esc(c.defesa || '–')}${c.ataque ? ' · ' + esc(c.ataque) : ''}</span></span>
        <button data-b-mapa="${esc(c.id)}" title="Pôr no mapa">◉</button>
        <button data-b-editar="${esc(c.id)}">Editar</button></li>`).join('') || '<li class="ajuda">Crie criaturas suas ou copie do manual do sistema.</li>'}</ul></section>`;
  }
  function editarCriatura(c) {
    const novo = !c;
    c = c ? { ...c } : { id: novoId('b'), nome: '', img: '', vida: 10, defesa: 10, armadura: 0, ataque: '1d20+2', dano: '1d6', notas: '' };
    const j = janela(`<div class="janela-topo"><h2>${novo ? 'Nova criatura' : 'Editar criatura'}</h2><button data-fechar-janela aria-label="Fechar">✕</button></div>
      <div class="linha-topo"><button class="retrato-token" data-c-img>${c.img ? `<img src="${esc(c.img)}" alt="">` : '🖼'}</button>
        <input data-c="nome" placeholder="Nome" value="${esc(c.nome)}"></div>
      <div class="tres">
        <label class="rot">Vida<input type="number" data-c="vida" value="${esc(c.vida)}"></label>
        <label class="rot">Defesa<input type="number" data-c="defesa" value="${esc(c.defesa)}"></label>
        <label class="rot">Armadura<input type="number" data-c="armadura" value="${esc(c.armadura)}"></label></div>
      <div class="tres" style="grid-template-columns:1fr 1fr">
        <label class="rot">Ataque<input data-c="ataque" value="${esc(c.ataque)}" placeholder="1d20+3"></label>
        <label class="rot">Dano<input data-c="dano" value="${esc(c.dano)}" placeholder="1d8+2"></label></div>
      <label class="rot">Notas e táticas<textarea data-c="notas">${esc(c.notas)}</textarea></label>
      <div class="linha-acoes">${novo ? '' : '<button class="perigo" data-c-apagar>Apagar</button>'}<span style="flex:1"></span><button class="primario" data-c-salvar>Salvar</button></div>`, { largura: 520 });
    j.el.addEventListener('click', (e) => {
      if (e.target.closest('[data-c-img]')) { escolherImagem((src) => { c.img = src; j.el.querySelector('[data-c-img]').innerHTML = `<img src="${esc(src)}" alt="">`; }, { busca: c.nome }); }
      if (e.target.closest('[data-c-salvar]')) {
        j.el.querySelectorAll('[data-c]').forEach(i => { c[i.dataset.c] = i.type === 'number' ? Number(i.value) : i.value; });
        if (!c.nome.trim()) { D.avisar('Dê um nome à criatura'); return; }
        const i = M.bestiario.findIndex(x => x.id === c.id);
        if (i >= 0) M.bestiario[i] = c; else M.bestiario.push(c);
        mudou('mestre'); j.fechar();
      }
      if (e.target.closest('[data-c-apagar]')) { M.bestiario = M.bestiario.filter(x => x.id !== c.id); M.encontros.forEach(en => { en.itens = en.itens.filter(i => i.id !== c.id); }); mudou('mestre'); j.fechar(); }
    });
  }
  function porNoMapa(c, qtd = 1) {
    const ids = [];
    for (let i = 0; i < qtd; i++) {
      const t = D.mapa.mesa.adicionarToken({ nome: qtd > 1 ? `${c.nome} ${i + 1}` : c.nome, lado: 'inimigo', img: c.img || '', pvMax: Number(c.vida) || 0, pv: Number(c.vida) || 0, defesa: c.defesa, armadura: c.armadura || 0, ataque: c.ataque || '', dano: c.dano || '' });
      ids.push(t.id);
    }
    return ids;
  }

  // ---------- encontros ----------
  function htmlEncontros() {
    return `<section class="bloco"><h3>Encontros salvos</h3>
      <div class="linha-acoes"><input id="enc-nome" placeholder="Nome do encontro" style="flex:1"><button class="primario" data-e="novo">Criar</button></div>
      ${M.encontros.map(en => `<div class="bloco">
        <div class="linha-topo"><b style="flex:1">${esc(en.nome)}</b><button data-e-usar="${esc(en.id)}" class="primario">Pôr no mapa e no combate</button><button class="perigo" data-e-apagar="${esc(en.id)}">✕</button></div>
        <ul class="lista">${en.itens.map(i => { const c = M.bestiario.find(x => x.id === i.id); return c ? `<li><span class="nome">${esc(c.nome)}</span>
          <button data-e-menos="${esc(en.id)}|${esc(i.id)}">−</button><b>${i.qtd}</b><button data-e-mais="${esc(en.id)}|${esc(i.id)}">+</button></li>` : ''; }).join('')}</ul>
        ${M.bestiario.length ? `<select data-e-add="${esc(en.id)}"><option value="">Adicionar criatura…</option>${M.bestiario.map(c => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('')}</select>` : '<p class="ajuda">Crie criaturas no bestiário primeiro.</p>'}
      </div>`).join('') || '<p class="ajuda">Monte grupos de criaturas para colocar no mapa de uma vez.</p>'}</section>`;
  }

  // ---------- tabelas ----------
  function htmlTabelas() {
    return `<section class="bloco"><h3>Tabelas aleatórias</h3>
      <ul class="lista">${M.tabelas.map(t => `<li><span class="nome">${esc(t.nome)}<span class="sub">${esc(t.dado)} · ${t.itens.length} resultados</span></span>
        <button class="primario" data-t-rolar="${esc(t.id)}">Rolar</button><button data-t-editar="${esc(t.id)}">Editar</button></li>`).join('')}</ul>
      <div class="linha-acoes"><button data-t="nova">+ Nova tabela</button></div></section>`;
  }
  function editarTabela(t) {
    const nova = !t;
    t = t ? { ...t } : { id: novoId('tb'), nome: '', dado: '', itens: [] };
    const j = janela(`<div class="janela-topo"><h2>${nova ? 'Nova tabela' : 'Editar tabela'}</h2><button data-fechar-janela aria-label="Fechar">✕</button></div>
      <label class="rot">Nome<input data-t="nome" value="${esc(t.nome)}"></label>
      <label class="rot">Um resultado por linha<textarea data-t="itens" rows="10">${esc(t.itens.join('\n'))}</textarea></label>
      <p class="ajuda">O dado é escolhido pelo número de linhas (6 linhas = 1d6). Resultados podem ter rolagens entre colchetes, como [2d6] moedas.</p>
      <div class="linha-acoes">${nova ? '' : '<button class="perigo" data-t-apagar>Apagar</button>'}<span style="flex:1"></span><button class="primario" data-t-salvar>Salvar</button></div>`, { largura: 520 });
    j.el.addEventListener('click', (e) => {
      if (e.target.closest('[data-t-salvar]')) {
        t.nome = j.el.querySelector('[data-t="nome"]').value.trim() || 'Tabela';
        t.itens = j.el.querySelector('[data-t="itens"]').value.split('\n').map(x => x.trim()).filter(Boolean);
        if (!t.itens.length) { D.avisar('Escreva pelo menos um resultado'); return; }
        t.dado = `1d${t.itens.length}`;
        const i = M.tabelas.findIndex(x => x.id === t.id);
        if (i >= 0) M.tabelas[i] = t; else M.tabelas.push(t);
        mudou('mestre'); j.fechar();
      }
      if (e.target.closest('[data-t-apagar]')) { M.tabelas = M.tabelas.filter(x => x.id !== t.id); mudou('mestre'); j.fechar(); }
    });
  }
  function rolarTabela(t) {
    const n = Math.floor(Math.random() * t.itens.length);
    const texto = t.itens[n].replace(/\[([^\]]+)\]/g, (m, expr) => { try { return String(rolar(expr).total); } catch { return m; } });
    D.postar({ tipo: 'rolagem', autor: 'Mestre', rotulo: t.nome, expressao: `1d${t.itens.length}`, total: n + 1, detalhes: [texto], marca: '',
      dados3d: codificar([{ faces: t.itens.map((_, i) => i + 1), dados: [{ v: n + 1, mantido: true }] }]) });
  }

  // ---------- aventuras ----------
  const CAMPOS_AV = [['gancho', 'Gancho'], ['objetivo', 'Objetivo'], ['local', 'Onde'], ['vilao', 'Quem está por trás'], ['complicacao', 'Complicação'], ['reviravolta', 'Reviravolta'], ['tesouro', 'Recompensa'], ['notas', 'Notas']];
  function htmlAventuras() {
    return `<section class="bloco"><h3>Aventuras</h3>
      <div class="linha-acoes"><button class="primario" data-a="gerar">Gerar aventura</button><button data-a="nova">Em branco</button></div>
      <ul class="lista">${M.aventuras.map(a => `<li><span class="nome">${esc(a.titulo)}<span class="sub">${esc(a.gancho || '')}</span></span><button data-a-abrir="${esc(a.id)}">Abrir</button></li>`).join('') || '<li class="ajuda">Gere uma ideia de aventura e ajuste do seu jeito.</li>'}</ul></section>`;
  }
  function gerarAventura() {
    const a = { id: novoId('av') };
    for (const [k] of CAMPOS_AV) if (AV[k]) a[k] = sorteio(AV[k]);
    a.titulo = `${a.objetivo[0].toUpperCase()}${a.objetivo.slice(1)}`;
    a.notas = '';
    return a;
  }
  function abrirAventura(a) {
    const j = janela(`<div class="janela-topo"><input data-av="titulo" value="${esc(a.titulo)}" style="flex:1;font-size:18px;font-weight:700"><button data-fechar-janela aria-label="Fechar">✕</button></div>
      ${CAMPOS_AV.map(([k, l]) => `<label class="rot">${l}<div class="linha-acoes"><textarea data-av="${k}" rows="${k === 'notas' ? 6 : 2}" style="flex:1">${esc(a[k] || '')}</textarea>
        ${AV[k] ? `<button data-av-sortear="${k}" title="Sortear outro">🎲</button>` : ''}</div></label>`).join('')}
      <div class="linha-acoes"><button class="perigo" data-av-apagar>Apagar</button><button data-av-chat>Mandar resumo no chat</button><span style="flex:1"></span><button class="primario" data-av-salvar>Salvar</button></div>`, { largura: 640 });
    const ler = () => j.el.querySelectorAll('[data-av]').forEach(i => { a[i.dataset.av] = i.value; });
    j.el.addEventListener('click', (e) => {
      const s = e.target.closest('[data-av-sortear]');
      if (s) { j.el.querySelector(`[data-av="${s.dataset.avSortear}"]`).value = sorteio(AV[s.dataset.avSortear]); return; }
      if (e.target.closest('[data-av-salvar]')) { ler(); const i = M.aventuras.findIndex(x => x.id === a.id); if (i >= 0) M.aventuras[i] = a; else M.aventuras.unshift(a); mudou('mestre'); j.fechar(); }
      if (e.target.closest('[data-av-apagar]')) { M.aventuras = M.aventuras.filter(x => x.id !== a.id); mudou('mestre'); j.fechar(); }
      if (e.target.closest('[data-av-chat]')) { ler(); D.postar({ tipo: 'texto', autor: 'Mestre', texto: `${a.titulo}: ${a.gancho}. Objetivo: ${a.objetivo}, em ${a.local}.` }); }
    });
  }

  // ---------- eventos ----------
  $('#aba-mestre').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.secao) { secao = d.secao; render(); return; }
    if (d.b === 'nova') editarCriatura(null);
    if (d.bEditar) editarCriatura(M.bestiario.find(x => x.id === d.bEditar));
    if (d.bMapa) { const ids = porNoMapa(M.bestiario.find(x => x.id === d.bMapa)); D.mapa.mesa.selecionar(ids); }
    if (d.e === 'novo') { M.encontros.push({ id: novoId('e'), nome: $('#enc-nome').value.trim() || `Encontro ${M.encontros.length + 1}`, itens: [] }); mudou('mestre'); }
    if (d.eApagar) { M.encontros = M.encontros.filter(x => x.id !== d.eApagar); mudou('mestre'); }
    if (d.eMais || d.eMenos) {
      const [eid, cid] = (d.eMais || d.eMenos).split('|'), en = M.encontros.find(x => x.id === eid), it = en.itens.find(x => x.id === cid);
      it.qtd += d.eMais ? 1 : -1; if (it.qtd <= 0) en.itens = en.itens.filter(x => x !== it);
      mudou('mestre');
    }
    if (d.eUsar) {
      const en = M.encontros.find(x => x.id === d.eUsar), ids = [];
      for (const it of en.itens) { const c = M.bestiario.find(x => x.id === it.id); if (c) ids.push(...porNoMapa(c, it.qtd)); }
      ids.forEach(id => D.mapa.entrarNoCombate(estado.mesa.tokens.find(t => t.id === id)));
      D.mapa.mesa.selecionar(ids); mudou('combate');
      D.postar({ tipo: 'sistema', texto: `Encontro: ${en.nome}.` });
    }
    if (d.t === 'nova') editarTabela(null);
    if (d.tEditar) editarTabela(M.tabelas.find(x => x.id === d.tEditar));
    if (d.tRolar) rolarTabela(M.tabelas.find(x => x.id === d.tRolar));
    if (d.a === 'gerar') abrirAventura(gerarAventura());
    if (d.a === 'nova') abrirAventura({ id: novoId('av'), titulo: 'Nova aventura' });
    if (d.aAbrir) abrirAventura({ ...M.aventuras.find(x => x.id === d.aAbrir) });
  });
  $('#aba-mestre').addEventListener('change', (e) => {
    if ('bCopiar' in e.target.dataset && e.target.value) {
      const m = (D.pacoteAtivo()?.compendio?.monstros || []).find(x => (x.id || x.nome) === e.target.value);
      if (m) editarCriatura({ id: novoId('b'), nome: m.nome, img: '', vida: m.vida, defesa: m.defesa, armadura: m.armadura || 0, ataque: m.ataque || '', dano: m.dano || '', notas: m.texto || '' });
      e.target.value = '';
    }
    if (e.target.dataset.eAdd && e.target.value) {
      const en = M.encontros.find(x => x.id === e.target.dataset.eAdd), it = en.itens.find(x => x.id === e.target.value);
      if (it) it.qtd++; else en.itens.push({ id: e.target.value, qtd: 1 });
      mudou('mestre');
    }
  });

  render();
  return { aoMudar(tipo) { if (tipo === 'mestre' || tipo === 'pacote') render(); } };
}
