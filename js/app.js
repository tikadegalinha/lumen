// Lumen: liga a interface (abas, chat, fichas, pacotes, compêndio) à mesa.
import { estado, mudou, ouvir, novoId } from './store.js';
import { rolar, avaliar, descrever, ErroDeRolagem } from './dice.js';
import { validarPacote, novoPersonagem, calcularFicha } from './pack.js';
import { iniciarMapa } from './mapaui.js';
import { escolherImagem } from './biblioteca.js';
import { iniciarMestre } from './mestre.js';
import { iniciarNuvem, NUVEM, aoMudarNuvem, souMestre, podeMexer, postarOnline, sussurrar, enviarSinal, levarFicha } from './nuvem.js';
import { iniciarOnline, mostrarEntrega } from './onlineui.js';

const PACOTES_EMBUTIDOS = ['packs/exemplo-d20.json', 'packs/dnd5e-srd.json', 'packs/fate-core.json', 'packs/cairn.json', 'packs/ironsworn.json', 'packs/forged-dark.json', 'packs/orc-3acoes.json', 'packs/d100-orc.json'];
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let pacotes = {};       // id -> pacote
let fichaAberta = null; // id do personagem
let painelOnline = null;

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

const online = () => !!NUVEM.mesa;
const souJogador = () => online() && !souMestre();

function postar(msg) {
  if (online() && postarOnline(msg)) return;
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
    if (m.privado) {
      const meu = m.de === NUVEM.user?.uid;
      const cab = m.tipo === 'entrega' ? (meu ? `Entrega para ${m.paraNome}` : `Entrega de ${m.autor}`) : (meu ? `Sussurro para ${m.paraNome}` : `Sussurro de ${m.autor}`);
      return `<div class="msg privado"><span class="hora">${hora}</span><div class="autor">${esc(cab)}</div>
        ${m.tipo === 'entrega' ? `<b>${esc(m.titulo)}</b> <button class="chip" data-ver-entrega="${esc(m.id)}">Ver</button>${m.texto ? '<br>' : ''}` : ''}${esc(m.texto)}</div>`;
    }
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
  } else if (/^\/(w|s|sussurro)\s/i.test(texto)) {
    sussurroDoChat(texto.replace(/^\/\S+\s+/, ''));
  } else if (/^\/(ajuda|help)$/i.test(texto)) {
    postar({ tipo: 'sistema', texto: 'Rolagens: /r 1d20+5, /r 4d6kh3, /r 2d6! (explode), /r 6d10>=7 (sucessos), /r d%, /r 4dF, /r 2d[0,1,1,2]. Use # para dar nome: /r 1d20+3 # Ataque. Com um personagem em "falar como", use os campos da ficha: /r 1d20+{mod_forca}. Numa mesa online: /w Nome mensagem manda um sussurro.' });
  } else {
    postar({ tipo: 'texto', autor: personagemFalando()?.nome || nomeJogador(), texto });
  }
});

function sussurroDoChat(resto) {
  if (!online()) { avisar('Sussurros funcionam numa mesa online (aba Online)'); return; }
  const baixo = resto.toLowerCase();
  const alvo = NUVEM.membros.filter(m => m.uid !== NUVEM.user.uid).sort((a, b) => b.nome.length - a.nome.length)
    .find(m => baixo.startsWith(m.nome.toLowerCase() + ' ') || baixo === m.nome.toLowerCase());
  if (!alvo) { avisar('Não achei esse nome na mesa. Use /w Nome mensagem'); return; }
  const texto = resto.slice(alvo.nome.length).trim();
  if (!texto) return;
  sussurrar(alvo.uid, texto).catch(e => avisar(e.message));
}

$('#chat-mensagens').addEventListener('click', (e) => {
  const id = e.target.dataset.verEntrega;
  if (id) { const x = NUVEM.privado.find(p => p.id === id); if (x) mostrarEntrega(x); }
});

$('#dados-rapidos').innerHTML = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd%', '4dF']
  .map(d => `<button data-dado="${d}">${d}</button>`).join('') + '<button data-dado="limpar" title="Limpar o chat">🧹</button>';
$('#dados-rapidos').addEventListener('click', (e) => {
  const d = e.target.dataset.dado;
  if (!d) return;
  if (d === 'limpar') { if (online()) { avisar('O chat da mesa online fica guardado na mesa'); return; } estado.chat = []; mudou('chat'); return; }
  rolarNoChat(d.startsWith('d') ? '1' + d : d, '', personagemFalando());
});

// ---------- Personagens e ficha ----------

function renderPersonagens() {
  $('#lista-personagens').innerHTML = estado.personagens.map(p => {
    const pac = pacoteDe(p);
    const deOutro = p.dono && p.dono !== NUVEM.user?.uid;
    const na = online() && !deOutro && (p.mesas || []).includes(NUVEM.mesa.id);
    return `<li><span class="nome">${esc(p.nome)}<span class="sub">${esc(pac?.nome || p.pacote)}${deOutro ? ' · de ' + esc(p.jogador || 'outro jogador') : ''}</span></span>
      ${online() && !deOutro ? `<button data-levar="${esc(p.id)}" class="${na ? 'ligado' : ''}" title="${na ? 'Tirar a ficha da mesa' : 'Levar a ficha para a mesa online'}">${na ? 'Na mesa ✓' : 'Levar'}</button>` : ''}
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
  const { abrir, naMesa, levar } = e.target.dataset;
  if (abrir) abrirFicha(abrir);
  if (levar) { const p = estado.personagens.find(x => x.id === levar); levarFicha(p, !(p.mesas || []).includes(NUVEM.mesa.id)).catch(er => avisar(er.message)); }
  if (naMesa) {
    const p = estado.personagens.find(x => x.id === naMesa);
    const ja = estado.mesa.tokens.find(t => t.cid === p.id);
    if (ja) { mesa.selecionar([ja.id]); return; }
    if (souJogador() && !(p.mesas || []).includes(NUVEM.mesa.id) && !p.dono) { avisar('Leve a ficha para a mesa primeiro (botão Levar)'); return; }
    const tk = mesa.adicionarToken({ nome: p.nome, cid: p.id, lado: 'heroi', img: p.retrato || '', dono: NUVEM.user?.uid });
    mesa.selecionar([tk.id]);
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
      <button class="retrato" data-retrato title="Escolher retrato">${p.retrato ? `<img src="${esc(p.retrato)}" alt="">` : '🖼'}</button>
      <input id="ficha-nome" value="${esc(p.nome)}" aria-label="Nome do personagem">
      <button data-fechar title="Fechar">✕</button>
    </div>
    ${[...grupos].map(([g, itens]) => `<section><h3>${esc(g)}</h3><div class="ficha-grade">${itens.join('')}</div></section>`).join('')}
    ${recursos.length ? `<section><h3>Recursos</h3><div style="display:grid;gap:6px">${recursos.join('')}</div></section>` : ''}
    ${pac.ficha.municoes?.length ? `<section><h3>Munição</h3><div class="ficha-grade">${pac.ficha.municoes.map(m =>
      `<label class="ficha-campo">${esc(m.nome)}<input type="number" min="0" data-municao="${esc(m.id)}" value="${esc(p.municao?.[m.id] ?? 0)}"></label>`).join('')}</div></section>` : ''}
    ${pac.ficha.ataques?.length ? `<section><h3>Ataques</h3><div class="rolagens">${pac.ficha.ataques.map((a, i) =>
      `<button data-atk-ficha="${i}" title="${esc(a.ataque)}${a.dano ? ' · dano ' + esc(a.dano) : ''}">${esc(a.nome)}${a.alcance ? ` · ${a.alcance} m` : ''}</button>`).join('')}</div>
      <p class="ajuda">Para atacar alguém no mapa, selecione o token e escolha o ataque.</p></section>` : ''}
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
  else if (e.target.closest('[data-retrato]')) {
    escolherImagem((src) => {
      p.retrato = src;
      estado.mesa.tokens.forEach(t => { if (t.cid === p.id) t.img = src; });
      mudou('personagens'); mudou('mesa');
    }, { busca: '' });
  }
  else if (d.rec) {
    p.recursos[d.rec] = (Number(p.recursos[d.rec]) || 0) + Number(d.delta);
    mudou('personagens');
  } else if (d.atkFicha !== undefined) {
    const a = pacoteDe(p).ficha.ataques[Number(d.atkFicha)];
    rolarNoChat(a.ataque, a.nome, p);
    if (a.dano) rolarNoChat(a.dano, a.nome + ': dano', p);
  } else if (d.rolar !== undefined) {
    const r = pacoteDe(p).ficha.rolagens[Number(d.rolar)];
    rolarNoChat(r.formula, r.nome, p);
  } else if (d.cond) {
    p.condicoes = p.condicoes.includes(d.cond) ? p.condicoes.filter(c => c !== d.cond) : [...p.condicoes, d.cond];
    mudou('personagens');
  } else if ('apagar' in d) {
    if (!confirmarDuasVezes(e.target)) return;
    estado.personagens = estado.personagens.filter(x => x.id !== p.id);
    estado.mesa.tokens.forEach(t => { if (t.cid === p.id) t.cid = null; });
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
  } else if (t.dataset.municao) {
    p.municao = p.municao || {};
    p.municao[t.dataset.municao] = Math.max(0, Number(t.value) || 0);
    mudou('personagens');
  } else if (t.dataset.recurso) {
    p.recursos[t.dataset.recurso] = Number(t.value) || 0;
    mudou('personagens');
  } else if (t.id === 'ficha-nome') {
    p.nome = t.value.trim() || p.nome;
    estado.mesa.tokens.forEach(tk => { if (tk.cid === p.id) tk.nome = p.nome; });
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
          ${secao === 'monstros' ? `<button data-comp-token="${esc(i.id || i.nome)}">Colocar no mapa</button>` : ''}
        </div></details>`).join('')}</div>`;
  }).join('');
  $('#lista-compendio').innerHTML = html || '<p class="ajuda">Nada no manual deste pacote.</p>';
}
$('#busca-compendio').addEventListener('input', renderCompendio);
$('#lista-compendio').addEventListener('click', (e) => {
  const d = e.target.dataset;
  if (d.compRolar) rolarNoChat(d.compRolar, d.rotulo, personagemFalando());
  if (d.compToken) {
    const m = (pacoteAtivo()?.compendio?.monstros || []).find(x => x.id === d.compToken || x.nome === d.compToken);
    if (m) mapa.colocarMonstro(m);
  }
});

// ---------- Geral ----------

let tempoAviso;
function avisar(texto) {
  const el = $('#aviso');
  el.textContent = texto; el.hidden = false;
  clearTimeout(tempoAviso);
  tempoAviso = setTimeout(() => { el.hidden = true; }, 2500);
}

function irParaAba(nome) {
  $$('.abas [data-aba]').forEach(x => x.classList.toggle('ativo', x.dataset.aba === nome));
  $$('.aba-conteudo').forEach(x => { x.hidden = x.id !== `aba-${nome}`; });
}
$$('.abas [data-aba]').forEach(b => b.addEventListener('click', () => irParaAba(b.dataset.aba)));

// numa mesa online, quem não é mestre não vê as ferramentas de mestre
function aplicarPapel() {
  const j = souJogador();
  document.body.classList.toggle('jogador', j);
  document.body.classList.toggle('online', online());
  if (j && ['montar', 'mestre'].includes($('.abas .ativo')?.dataset.aba)) irParaAba('chat');
  if (j && ['desenho', 'nevoa'].includes(mesa.st.modo)) $('[data-modo="mover"]').click();
  $('#selo-online').hidden = !online();
  $('#selo-online').textContent = online() ? `● ${NUVEM.mesa.nome}` : '';
  mesa.desenhar();
}

$('#btn-painel').addEventListener('click', (e) => {
  const aberto = document.body.classList.toggle('painel-aberto');
  e.currentTarget.setAttribute('aria-expanded', aberto);
  e.currentTarget.textContent = aberto ? '✕ Fechar painel' : '💬 Painel';
});

$('#nome-jogador').value = estado.jogador;
$('#nome-jogador').addEventListener('change', (e) => { estado.jogador = e.target.value.trim(); mudou('jogador'); });

ouvir((ev) => {
  if (ev.tipo === 'erro-salvar') { avisar('O navegador ficou sem espaço. Tente uma imagem de fundo menor.'); return; }
  if (ev.tipo === 'chat') renderChat();
  if (ev.tipo === 'pacote') { renderPacotes(); renderCompendio(); renderFicha(); }
  if (ev.tipo === 'personagens') { renderPersonagens(); renderFalarComo(); renderFicha(); painelOnline?.render(); }
  if (ev.tipo === 'jogador') { renderFalarComo(); if (document.activeElement !== $('#nome-jogador')) $('#nome-jogador').value = estado.jogador; }
  mapa.aoMudar(ev.tipo);
  mestre.aoMudar(ev.tipo);
});

await carregarPacotes();
const mapa = iniciarMapa({
  pacoteAtivo, pacoteDe, postar, rolarNoChat, abrirFicha, avisar, nomeJogador,
  jogador: souJogador,
  podeMexer: (t) => !online() || podeMexer(t),
  aoSinal: (x, y) => { if (online()) enviarSinal(x, y); },
});
const mesa = mapa.mesa;
const mestre = iniciarMestre({ postar, avisar, pacoteAtivo, mapa });
painelOnline = iniciarOnline({ avisar, pacoteAtivo, irParaChat: (texto) => { irParaAba('chat'); document.body.classList.add('painel-aberto'); const i = $('#chat-texto'); i.value = texto; i.focus(); } });
aoMudarNuvem((ev) => {
  if (typeof ev === 'object' && ev.sinal) { mesa.sinal(ev.sinal.x, ev.sinal.y, '#7fd1ff', true); return; }
  if (typeof ev === 'object' && ev.entrega) { avisar(`${ev.entrega.autor} entregou algo para você`); return; }
  if (ev === 'mesa' || ev === 'conta' || ev === 'membros') { aplicarPapel(); renderPersonagens(); }
});
iniciarNuvem();
renderPacotes();
renderChat();
renderPersonagens();
renderFalarComo();
renderCompendio();
if (!estado.chat.length) postar({ tipo: 'sistema', texto: 'Bem-vindo ao Lumen. Digite /ajuda para ver como rolar dados.' });

// App instalável: registra o service worker quando o site é servido por http(s).
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.lumenNativo) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Service worker não registrado', e));
}
