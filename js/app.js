// Lumen: liga a interface (abas, chat, fichas, pacotes, compêndio) à mesa.
import { estado, mudou, ouvir, novoId } from './store.js';
import { rolar, avaliar, descrever, ErroDeRolagem } from './dice.js';
import { validarPacote, novoPersonagem, calcularFicha } from './pack.js';
import { criarMesa } from './mesa.js';

const PACOTES_EMBUTIDOS = ['packs/exemplo-d20.json'];
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let pacotes = {};       // id -> pacote
let fichaAberta = null; // id do personagem

// ---------- Pacotes ----------

async function carregarPacotes() {
  for (const url of PACOTES_EMBUTIDOS) {
    try {
      const p = await (await fetch(url)).json();
      p._embutido = true;
      pacotes[p.id] = p;
    } catch (e) { console.error('Falha ao carregar', url, e); }
  }
  for (const p of estado.pacotesImportados) pacotes[p.id] = p;
  if (!pacotes[estado.pacoteAtivo]) estado.pacoteAtivo = Object.keys(pacotes)[0];
}

const pacoteAtivo = () => pacotes[estado.pacoteAtivo];
const pacoteDe = (personagem) => pacotes[personagem?.pacote] || pacoteAtivo();

function renderPacotes() {
  $('#nome-sistema').textContent = pacoteAtivo()?.nome || 'nenhum';
  $('#lista-pacotes').innerHTML = Object.values(pacotes).map(p => `
    <li class="${p.id === estado.pacoteAtivo ? 'ativo' : ''}">
      <span class="nome">${esc(p.nome)} <small>v${esc(p.versao)}</small>
        <span class="sub">${esc(p.autor || '')}${p.licenca ? ' · ' + esc(p.licenca) : ''}</span></span>
      ${p.id === estado.pacoteAtivo ? '<small>em uso</small>' : `<button data-usar="${esc(p.id)}">Usar</button>`}
      ${p._embutido ? '' : `<button class="perigo" data-remover-pacote="${esc(p.id)}" title="Remover pacote">✕</button>`}
    </li>`).join('');
}

$('#lista-pacotes').addEventListener('click', (e) => {
  const usar = e.target.dataset.usar, remover = e.target.dataset.removerPacote;
  if (usar) { estado.pacoteAtivo = usar; mudou('pacote'); avisar(`Usando ${pacotes[usar].nome}`); }
  if (remover) {
    if (estado.personagens.some(p => p.pacote === remover)) { avisar('Há personagens usando esse pacote'); return; }
    estado.pacotesImportados = estado.pacotesImportados.filter(p => p.id !== remover);
    delete pacotes[remover];
    if (estado.pacoteAtivo === remover) estado.pacoteAtivo = Object.keys(pacotes)[0];
    mudou('pacote');
  }
});

$('#btn-importar-pacote').addEventListener('click', () => $('#arquivo-pacote').click());
$('#arquivo-pacote').addEventListener('change', async (e) => {
  const arq = e.target.files[0];
  e.target.value = '';
  if (!arq) return;
  let p;
  try { p = JSON.parse(await arq.text()); }
  catch (err) { mostrarValidacao({ ok: false, erros: ['O arquivo não é um JSON válido: ' + err.message], avisos: [] }); return; }
  const r = validarPacote(p);
  mostrarValidacao(r, p);
  if (!r.ok) return;
  if (pacotes[p.id]?._embutido) { mostrarValidacao({ ok: false, erros: [`O id "${p.id}" já é de um pacote embutido. Troque o id.`], avisos: [] }); return; }
  delete p._embutido;
  estado.pacotesImportados = estado.pacotesImportados.filter(x => x.id !== p.id).concat(p);
  pacotes[p.id] = p;
  estado.pacoteAtivo = p.id;
  mudou('pacote');
});

function mostrarValidacao(r, p) {
  const lista = (titulo, itens) => itens.length ? `<strong>${titulo}</strong><ul>${itens.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  $('#resultado-pacote').innerHTML = `<div class="validacao ${r.ok ? 'ok' : 'ruim'}">
    ${r.ok ? `Pacote <strong>${esc(p.nome)}</strong> importado e em uso.` : 'O pacote não foi importado.'}
    ${lista('Erros', r.erros)}${lista('Avisos', r.avisos)}</div>`;
}

$('#btn-exportar-pacote').addEventListener('click', () => {
  const p = { ...pacoteAtivo() };
  delete p._embutido;
  baixar(`${p.id}.json`, JSON.stringify(p, null, 2));
});

function baixar(nome, texto) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- Chat e dados ----------

function nomeJogador() { return estado.jogador.trim() || 'Jogador'; }

function postar(msg) {
  estado.chat.push({ id: novoId('m'), hora: Date.now(), ...msg });
  if (estado.chat.length > 300) estado.chat.splice(0, estado.chat.length - 300);
  mudou('chat');
}

// Rola uma expressão e manda para o chat. "personagem" dá as variáveis da ficha.
function rolarNoChat(expressao, rotulo, personagem) {
  const pac = pacoteDe(personagem);
  const vars = personagem ? calcularFicha(pac, personagem) : {};
  try {
    const r = rolar(expressao, vars);
    let marca = '';
    const primeiro = r.rolagens[0];
    if (primeiro && pac?.dados) {
      const natural = primeiro.dados.find(d => d.mantido)?.v;
      const ctx = { natural, total: r.total };
      try { if (pac.dados.critico && avaliar(pac.dados.critico, ctx).total) marca = 'critico'; } catch { /* regra inválida */ }
      try { if (!marca && pac.dados.falha_critica && avaliar(pac.dados.falha_critica, ctx).total) marca = 'falha'; } catch { /* idem */ }
    }
    postar({
      tipo: 'rolagem', autor: personagem?.nome || nomeJogador(), rotulo: rotulo || '', expressao,
      total: r.total, detalhes: r.rolagens.map(descrever), marca,
    });
  } catch (e) {
    postar({ tipo: 'erro', autor: nomeJogador(), texto: e instanceof ErroDeRolagem ? `Não consegui rolar "${expressao}": ${e.message}` : String(e) });
  }
}

function renderChat() {
  const caixa = $('#chat-mensagens');
  const noFim = caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 40;
  caixa.innerHTML = estado.chat.map(m => {
    const hora = new Date(m.hora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (m.tipo === 'sistema') return `<div class="msg sistema">${esc(m.texto)}</div>`;
    if (m.tipo === 'rolagem') {
      const det = m.detalhes.map(d => esc(d).replace(/~([^~]+)~/g, '<s>$1</s>')).join('<br>');
      return `<div class="msg rolagem ${m.marca || ''}">
        <span class="hora">${hora}</span><div class="autor">${esc(m.autor)}</div>
        <div class="rotulo">${esc(m.rotulo || m.expressao)}${m.marca === 'critico' ? ' · crítico!' : m.marca === 'falha' ? ' · falha crítica' : ''}</div>
        <div class="total">${esc(m.total)}</div>
        <div class="detalhe">${esc(m.expressao)}${det ? '<br>' + det : ''}</div></div>`;
    }
    return `<div class="msg ${m.tipo === 'erro' ? 'erro' : ''}"><span class="hora">${hora}</span>
      <div class="autor">${esc(m.autor)}</div>${esc(m.texto)}</div>`;
  }).join('') || '<div class="msg sistema">Digite /r 1d20+3 para rolar, ou clique nos dados abaixo.</div>';
  if (noFim) caixa.scrollTop = caixa.scrollHeight;
}

function renderFalarComo() {
  const sel = $('#falar-como'), atual = sel.value;
  sel.innerHTML = `<option value="">${esc(nomeJogador())}</option>` +
    estado.personagens.map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('');
  sel.value = estado.personagens.some(p => p.id === atual) ? atual : '';
}
const personagemFalando = () => estado.personagens.find(p => p.id === $('#falar-como').value);

$('#chat-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const entrada = $('#chat-texto');
  const texto = entrada.value.trim();
  if (!texto) return;
  entrada.value = '';
  const m = texto.match(/^\/(r|roll|rolar)\s+(.+)$/i);
  if (m) {
    // "/r 1d20+5 # Ataque" usa o que vem depois de # como rótulo
    const [expr, rotulo] = m[2].split('#').map(s => s.trim());
    rolarNoChat(expr, rotulo, personagemFalando());
  } else if (/^\/(ajuda|help)$/i.test(texto)) {
    postar({ tipo: 'sistema', texto: 'Rolagens: /r 1d20+5, /r 4d6kh3, /r 2d6! (explode), /r 6d10>=7 (sucessos), /r d%, /r 4dF, /r 2d[0,1,1,2]. Use # para dar nome: /r 1d20+3 # Ataque. Com um personagem em "falar como", use os campos da ficha: /r 1d20+{mod_forca}.' });
  } else {
    postar({ tipo: 'texto', autor: personagemFalando()?.nome || nomeJogador(), texto });
  }
});

$('#dados-rapidos').innerHTML = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd%', '4dF']
  .map(d => `<button data-dado="${d}">${d}</button>`).join('') + '<button data-dado="limpar" title="Limpar o chat">🧹</button>';
$('#dados-rapidos').addEventListener('click', (e) => {
  const d = e.target.dataset.dado;
  if (!d) return;
  if (d === 'limpar') { estado.chat = []; mudou('chat'); return; }
  rolarNoChat(d.startsWith('d') ? '1' + d : d, '', personagemFalando());
});

// ---------- Personagens e ficha ----------

function renderPersonagens() {
  $('#lista-personagens').innerHTML = estado.personagens.map(p => {
    const pac = pacoteDe(p);
    return `<li><span class="nome">${esc(p.nome)}<span class="sub">${esc(pac?.nome || p.pacote)}</span></span>
      <button data-abrir="${esc(p.id)}">Ficha</button>
      <button data-na-mesa="${esc(p.id)}" title="Colocar token na mesa">◉</button></li>`;
  }).join('') || '<li class="ajuda">Nenhum personagem ainda.</li>';
}

$('#btn-novo-personagem').addEventListener('click', () => {
  const p = novoPersonagem(pacoteAtivo(), `Personagem ${estado.personagens.length + 1}`);
  estado.personagens.push(p);
  mudou('personagens');
  abrirFicha(p.id);
});

$('#lista-personagens').addEventListener('click', (e) => {
  const { abrir, naMesa } = e.target.dataset;
  if (abrir) abrirFicha(abrir);
  if (naMesa) {
    const p = estado.personagens.find(x => x.id === naMesa);
    const casa = mesa.casaNoCentro();
    const tk = mesa.adicionarToken({ nome: p.nome, personagemId: p.id, c: casa.c, l: casa.l });
    mesa.selecionar(tk.id);
  }
});

function abrirFicha(id) { fichaAberta = id; renderFicha(); }
function fecharFicha() { fichaAberta = null; $('#ficha').hidden = true; }

function renderFicha() {
  const el = $('#ficha');
  const p = estado.personagens.find(x => x.id === fichaAberta);
  if (!p) { el.hidden = true; return; }
  const pac = pacoteDe(p);
  if (!pac) { el.hidden = false; el.innerHTML = `<p>O pacote "${esc(p.pacote)}" não está instalado.</p><button data-fechar>Fechar</button>`; return; }
  const v = calcularFicha(pac, p);
  const foco = document.activeElement?.dataset?.campo;

  const grupos = new Map();
  const noGrupo = (g, html) => { if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(html); };

  for (const a of pac.ficha.atributos) {
    const val = p.valores[a.id];
    let input;
    if (a.tipo === 'texto') input = `<input data-campo="${a.id}" value="${esc(val)}">`;
    else if (a.tipo === 'caixa') { noGrupo(a.grupo || 'Ficha', `<label class="ficha-campo caixa"><input type="checkbox" data-campo="${a.id}" ${val ? 'checked' : ''}>${esc(a.nome)}</label>`); continue; }
    else if (a.tipo === 'lista') input = `<select data-campo="${a.id}">${(a.opcoes || []).map(o => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    else input = `<input type="number" data-campo="${a.id}" value="${esc(val)}" ${a.min !== undefined ? `min="${a.min}"` : ''} ${a.max !== undefined ? `max="${a.max}"` : ''}>`;
    noGrupo(a.grupo || 'Ficha', `<label class="ficha-campo">${esc(a.nome)}${input}</label>`);
  }
  const recursos = [];
  for (const c of pac.ficha.campos || []) {
    if (c.tipo === 'recurso') {
      const max = v[`${c.id}_max`] ?? 0, atual = p.recursos[c.id] ?? 0;
      const frac = max > 0 ? Math.max(0, Math.min(1, atual / max)) : 0;
      recursos.push(`<div class="recurso"><div class="nome">${esc(c.nome)}
        <div class="barra"><i style="width:${frac * 100}%"></i></div></div>
        <button data-rec="${c.id}" data-delta="-1">−</button>
        <input type="number" data-recurso="${c.id}" value="${esc(atual)}">
        <span>/ ${esc(max)}</span>
        <button data-rec="${c.id}" data-delta="1">+</button></div>`);
    } else {
      noGrupo(c.grupo || 'Calculado', `<div class="ficha-campo calc">${esc(c.nome)}<output>${esc(fmtNum(v[c.id]))}</output></div>`);
    }
  }

  el.hidden = false;
  el.innerHTML = `
    <div class="ficha-topo">
      <input id="ficha-nome" value="${esc(p.nome)}" aria-label="Nome do personagem">
      <button data-fechar title="Fechar">✕</button>
    </div>
    ${[...grupos].map(([g, itens]) => `<section><h3>${esc(g)}</h3><div class="ficha-grade">${itens.join('')}</div></section>`).join('')}
    ${recursos.length ? `<section><h3>Recursos</h3><div style="display:grid;gap:6px">${recursos.join('')}</div></section>` : ''}
    ${pac.ficha.rolagens?.length ? `<section><h3>Rolagens</h3><div class="rolagens">${pac.ficha.rolagens.map((r, i) =>
      `<button data-rolar="${i}" title="${esc(r.formula)}">${esc(r.nome)}</button>`).join('')}</div></section>` : ''}
    ${pac.condicoes?.length ? `<section><h3>Condições</h3><div class="condicoes">${pac.condicoes.map(c =>
      `<button class="chip ${p.condicoes.includes(c.id) ? 'ligado' : ''}" data-cond="${esc(c.id)}" title="${esc(c.efeito || '')}">${esc(c.nome)}</button>`).join('')}</div></section>` : ''}
    <section><h3>Anotações</h3><textarea data-notas>${esc(p.notas)}</textarea></section>
    <div class="linha-acoes"><button class="perigo" data-apagar>Apagar personagem</button></div>`;
  if (foco) { const f = el.querySelector(`[data-campo="${foco}"]`); f?.focus(); }
}

function fmtNum(n) { return typeof n === 'number' ? (Number.isInteger(n) ? n : n.toFixed(1)) : n; }

$('#ficha').addEventListener('click', (e) => {
  const p = estado.personagens.find(x => x.id === fichaAberta);
  if (!p) return;
  const d = e.target.dataset;
  if ('fechar' in d) fecharFicha();
  else if (d.rec) {
    p.recursos[d.rec] = (Number(p.recursos[d.rec]) || 0) + Number(d.delta);
    mudou('personagens');
  } else if (d.rolar !== undefined) {
    const r = pacoteDe(p).ficha.rolagens[Number(d.rolar)];
    rolarNoChat(r.formula, r.nome, p);
  } else if (d.cond) {
    p.condicoes = p.condicoes.includes(d.cond) ? p.condicoes.filter(c => c !== d.cond) : [...p.condicoes, d.cond];
    mudou('personagens');
  } else if ('apagar' in d) {
    if (!confirmarDuasVezes(e.target)) return;
    estado.personagens = estado.personagens.filter(x => x.id !== p.id);
    estado.mesa.tokens.forEach(t => { if (t.personagemId === p.id) t.personagemId = null; });
    fecharFicha();
    mudou('personagens');
  }
});

// Confirmação sem janela do navegador: o primeiro clique pede, o segundo confirma.
function confirmarDuasVezes(botao) {
  if (botao.dataset.confirmando) return true;
  botao.dataset.confirmando = '1';
  const texto = botao.textContent;
  botao.textContent = 'Clique de novo para confirmar';
  setTimeout(() => { delete botao.dataset.confirmando; botao.textContent = texto; }, 3000);
  return false;
}

$('#ficha').addEventListener('change', (e) => {
  const p = estado.personagens.find(x => x.id === fichaAberta);
  if (!p) return;
  const t = e.target;
  if (t.dataset.campo) {
    p.valores[t.dataset.campo] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) : t.value;
    mudou('personagens');
  } else if (t.dataset.recurso) {
    p.recursos[t.dataset.recurso] = Number(t.value) || 0;
    mudou('personagens');
  } else if (t.id === 'ficha-nome') {
    p.nome = t.value.trim() || p.nome;
    estado.mesa.tokens.forEach(tk => { if (tk.personagemId === p.id) tk.nome = p.nome; });
    mudou('personagens');
  } else if ('notas' in t.dataset) {
    p.notas = t.value; mudou('notas');
  }
});

// ---------- Compêndio ----------

const NOMES_SECAO = { itens: 'Itens', magias: 'Magias', monstros: 'Monstros' };
const NOMES_CAMPO = { tipo: 'Tipo', dano: 'Dano', alcance: 'Alcance', armadura: 'Armadura', custo: 'Custo', defesa: 'Defesa', vida: 'Vida', ataque: 'Ataque', municao: 'Munição' };

function renderCompendio() {
  const pac = pacoteAtivo();
  const busca = $('#busca-compendio').value.trim().toLowerCase();
  const comp = pac?.compendio || {};
  const html = Object.entries(comp).map(([secao, itens]) => {
    const filtrados = itens.filter(i => !busca || JSON.stringify(i).toLowerCase().includes(busca));
    if (!filtrados.length) return '';
    return `<div class="comp-grupo"><h4>${esc(NOMES_SECAO[secao] || secao)}</h4>${filtrados.map(i => `
      <details class="comp-item"><summary>${esc(i.nome)}</summary>
        <dl>${Object.entries(i).filter(([k, v]) => NOMES_CAMPO[k] && typeof v !== 'object').map(([k, v]) =>
          `<dt>${NOMES_CAMPO[k]}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
        ${i.texto ? `<p>${esc(i.texto)}</p>` : ''}
        <div class="linha-acoes">
          ${i.dano ? `<button data-comp-rolar="${esc(i.dano)}" data-rotulo="${esc(i.nome)}">Rolar dano</button>` : ''}
          ${i.ataque ? `<button data-comp-rolar="${esc(i.ataque)}" data-rotulo="${esc(i.nome)}: ataque">Rolar ataque</button>` : ''}
          ${secao === 'monstros' ? `<button data-comp-token="${esc(i.nome)}">Colocar na mesa</button>` : ''}
        </div></details>`).join('')}</div>`;
  }).join('');
  $('#lista-compendio').innerHTML = html || '<p class="ajuda">Nada no compêndio deste pacote.</p>';
}
$('#busca-compendio').addEventListener('input', renderCompendio);
$('#lista-compendio').addEventListener('click', (e) => {
  const d = e.target.dataset;
  if (d.compRolar) rolarNoChat(d.compRolar, d.rotulo, personagemFalando());
  if (d.compToken) {
    const casa = mesa.casaNoCentro();
    const tk = mesa.adicionarToken({ nome: d.compToken, c: casa.c, l: casa.l, cor: '#8b5a5a' });
    mesa.selecionar(tk.id);
  }
});

// ---------- Mesa ----------

const mesa = criarMesa($('#mapa'), {
  grade: () => pacoteAtivo()?.grade || {},
  barraDoToken(tk) {
    const p = estado.personagens.find(x => x.id === tk.personagemId);
    if (!p) return null;
    const pac = pacoteDe(p);
    const rec = (pac?.ficha.campos || []).find(c => c.tipo === 'recurso');
    if (!rec) return null;
    const v = calcularFicha(pac, p);
    return { atual: p.recursos[rec.id] ?? 0, max: v[`${rec.id}_max`] ?? 0 };
  },
  abrirToken(tk) { if (tk.personagemId) abrirFicha(tk.personagemId); },
  aoSelecionar: renderPainelToken,
});

function renderPainelToken(tk) {
  const el = $('#painel-token');
  if (!tk) { el.hidden = true; return; }
  el.hidden = false;
  el.dataset.token = tk.id;
  el.innerHTML = `
    <h3>Token</h3>
    <label>Nome<input data-tk="nome" value="${esc(tk.nome)}"></label>
    <div class="linha">
      <label>Cor<input type="color" data-tk="cor" value="${esc(tk.cor)}"></label>
      <label>Tamanho<select data-tk="tamanho">${[1, 2, 3, 4].map(n => `<option ${n === tk.tamanho ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    </div>
    <label>Personagem<select data-tk="personagemId"><option value="">nenhum</option>${estado.personagens.map(p =>
      `<option value="${esc(p.id)}" ${p.id === tk.personagemId ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>
    <div class="linha">
      ${tk.personagemId ? '<button data-tk-acao="ficha">Abrir ficha</button>' : ''}
      <button class="perigo" data-tk-acao="remover">Remover</button>
    </div>`;
}

$('#painel-token').addEventListener('change', (e) => {
  const tk = estado.mesa.tokens.find(x => x.id === $('#painel-token').dataset.token);
  const campo = e.target.dataset.tk;
  if (!tk || !campo) return;
  let v = e.target.value;
  if (campo === 'tamanho') v = Number(v);
  if (campo === 'personagemId') {
    v = v || null;
    const p = estado.personagens.find(x => x.id === v);
    if (p) tk.nome = p.nome;
  }
  tk[campo] = v;
  mudou('mesa');
  renderPainelToken(tk);
});
$('#painel-token').addEventListener('click', (e) => {
  const tk = estado.mesa.tokens.find(x => x.id === $('#painel-token').dataset.token);
  const acao = e.target.dataset.tkAcao;
  if (!tk || !acao) return;
  if (acao === 'remover') mesa.removerToken(tk.id);
  if (acao === 'ficha') abrirFicha(tk.personagemId);
});

const DICAS = {
  mover: 'Arraste tokens para mover. Arraste o vazio para andar pelo mapa. Roda do mouse dá zoom. Duplo clique abre a ficha.',
  regua: 'Arraste para medir a distância.',
  token: 'Clique numa casa para colocar um token.',
};
function usarFerramenta(f) {
  mesa.setFerramenta(f);
  $$('[data-ferramenta]').forEach(b => b.classList.toggle('ativo', b.dataset.ferramenta === f));
  $('#dica-mesa').textContent = DICAS[f];
}
$$('[data-ferramenta]').forEach(b => b.addEventListener('click', () => usarFerramenta(b.dataset.ferramenta)));

$('#btn-grade').addEventListener('click', () => { estado.mesa.mostrarGrade = !estado.mesa.mostrarGrade; mudou('mesa'); });
$('#btn-centro').addEventListener('click', () => mesa.centralizar());
$('#btn-fundo').addEventListener('click', () => $('#arquivo-fundo').click());
$('#arquivo-fundo').addEventListener('change', async (e) => {
  const arq = e.target.files[0];
  e.target.value = '';
  if (!arq) return;
  // Reduz a imagem para caber no armazenamento do navegador.
  const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = URL.createObjectURL(arq); });
  const maior = 2400, esc_ = Math.min(1, maior / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * esc_); c.height = Math.round(img.height * esc_);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  estado.mesa.fundo = c.toDataURL('image/jpeg', 0.82);
  estado.mesa.fundoLargura = c.width;
  estado.mesa.fundoAltura = c.height;
  mesa.carregarFundo();
  mudou('mesa');
});

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select')) return;
  const atalhos = { v: 'mover', r: 'regua', t: 'token' };
  if (atalhos[e.key.toLowerCase()]) usarFerramenta(atalhos[e.key.toLowerCase()]);
  if ((e.key === 'Delete' || e.key === 'Backspace') && mesa.selecionado) mesa.removerToken(mesa.selecionado);
  if (e.key === 'Escape') { fecharFicha(); mesa.selecionar(null); }
});

// ---------- Geral ----------

let tempoAviso;
function avisar(texto) {
  const el = $('#aviso');
  el.textContent = texto; el.hidden = false;
  clearTimeout(tempoAviso);
  tempoAviso = setTimeout(() => { el.hidden = true; }, 2500);
}

$$('.abas [data-aba]').forEach(b => b.addEventListener('click', () => {
  $$('.abas [data-aba]').forEach(x => x.classList.toggle('ativo', x === b));
  $$('.aba-conteudo').forEach(x => { x.hidden = x.id !== `aba-${b.dataset.aba}`; });
}));

$('#nome-jogador').value = estado.jogador;
$('#nome-jogador').addEventListener('change', (e) => { estado.jogador = e.target.value.trim(); mudou('jogador'); });

ouvir((ev) => {
  if (ev.tipo === 'erro-salvar') { avisar('O navegador ficou sem espaço. Tente uma imagem de fundo menor.'); return; }
  if (ev.tipo === 'chat') renderChat();
  if (ev.tipo === 'pacote') { renderPacotes(); renderCompendio(); renderFicha(); mesa.desenhar(); }
  if (ev.tipo === 'personagens') { renderPersonagens(); renderFalarComo(); renderFicha(); mesa.desenhar(); renderPainelToken(estado.mesa.tokens.find(t => t.id === mesa.selecionado)); }
  if (ev.tipo === 'jogador') renderFalarComo();
  if (ev.tipo === 'mesa') mesa.desenhar();
});

await carregarPacotes();
renderPacotes();
renderChat();
renderPersonagens();
renderFalarComo();
renderCompendio();
usarFerramenta('mover');
if (!estado.chat.length) postar({ tipo: 'sistema', texto: 'Bem-vindo ao Lumen. Digite /ajuda para ver como rolar dados.' });

// App instalável: registra o service worker quando o site é servido por http(s).
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.lumenNativo) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Service worker não registrado', e));
}
