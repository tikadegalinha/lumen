// Lumen: liga a interface (abas, chat, fichas, pacotes, compêndio) à mesa.
import { estado, mudou, ouvir, novoId } from './store.js';
import { rolar, avaliar, descrever, contextoDados, ErroDeRolagem } from './dice.js';
import { validarPacote, novoPersonagem, calcularFicha, secoesDaFicha, valorOpcao, nomeOpcao } from './pack.js';
import { iniciarMapa } from './mapaui.js';
import { escolherImagem } from './biblioteca.js';
import { iniciarMestre } from './mestre.js';
import { iniciarNuvem, NUVEM, aoMudarNuvem, souMestre, podeMexer, postarOnline, sussurrar, postarSecreto, enviarSinal, levarFicha, apagarPersonagem, nomePublico, vidaDeOutro, pedirDano, baixarImagem, pausarMesa } from './nuvem.js';
import { iniciarOnline, mostrarEntrega } from './onlineui.js';
import { iniciarMenu } from './menu.js';
import { iniciarAtualizar } from './atualizar.js';
import { iniciarComeco } from './comeco.js';
import { iniciarSom } from './som.js';
import { iniciarVez, minhaVez } from './vez.js';
import { iniciarDados3d, codificar } from './dados3d.js';
import { atalhosDe, htmlAtalhos, editarAtalhos } from './atalhos.js';
import { baixarFichaPdf } from './fichapdf.js';
import { htmlNivel, abrirGuiaDeNivel, desfazerSubida } from './nivel.js';
import { aplicarMudancas } from './nivel-regras.js';
import { PACOTE_DEMO, entrarDemo, sairDemo } from './demo.js';
import { iniciarComunidade } from './comunidade.js';

const PACOTES_EMBUTIDOS = ['packs/exemplo-d20.json', 'packs/dnd5e-srd.json', 'packs/fate-core.json', 'packs/cairn.json', 'packs/ironsworn.json', 'packs/forged-dark.json', 'packs/orc-3acoes.json', 'packs/d100-orc.json', 'packs/fabula-ultima.json'];
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let pacotes = {};       // id -> pacote
const embutidos = {};
let fichaAberta = null; // id do personagem
let painelOnline = null;
let dados3d = null;     // dados que rolam pela mesa
let comeco = null;      // abas de quem é novo e guia da demonstração

// ---------- Pacotes ----------

async function carregarPacotes() {
  for (const url of PACOTES_EMBUTIDOS) {
    try {
      const p = await (await fetch(url)).json();
      p._embutido = true;
      embutidos[p.id] = p;
    } catch (e) { console.error('Falha ao carregar', url, e); }
  }
  juntarPacotes();
  if (!pacotes[estado.pacoteAtivo]) estado.pacoteAtivo = Object.keys(pacotes)[0];
}

// Na mesa online vale o pacote do mestre; os que vieram de mesas ficam para abrir a ficha fora dela.
function juntarPacotes() {
  pacotes = { ...estado.pacotesMesa };
  for (const p of estado.pacotesImportados) pacotes[p.id] = p;
  if (NUVEM.pacote) pacotes[NUVEM.pacote.id] = NUVEM.pacote;
  Object.assign(pacotes, embutidos);
}
const importado = (id) => estado.pacotesImportados.some(p => p.id === id);

const pacoteAtivo = () => pacotes[estado.pacoteAtivo];
const pacoteDe = (personagem) => pacotes[personagem?.pacote] || pacoteAtivo();

function renderPacotes() {
  $('#nome-sistema').textContent = pacoteAtivo()?.nome || 'nenhum';
  $('#lista-pacotes').innerHTML = Object.values(pacotes).map(p => `
    <li class="${p.id === estado.pacoteAtivo ? 'ativo' : ''}">
      <span class="nome">${esc(p.nome)} <small>v${esc(p.versao)}</small>
        <span class="sub">${esc(p.autor || '')}${p.licenca ? ' · ' + esc(p.licenca) : ''}</span></span>
      ${p.id === estado.pacoteAtivo ? '<small>em uso</small>' : `<button data-usar="${esc(p.id)}">Usar</button>`}
      ${!importado(p.id) ? '' : `<button class="perigo" data-remover-pacote="${esc(p.id)}" title="Remover pacote">✕</button>`}
    </li>`).join('');
}

$('#lista-pacotes').addEventListener('click', (e) => {
  const usar = e.target.dataset.usar, remover = e.target.dataset.removerPacote;
  if (usar) { estado.pacoteAtivo = usar; mudou('pacote'); avisar(`Usando ${pacotes[usar].nome}`); }
  if (remover) {
    if (estado.personagens.some(p => p.pacote === remover)) { avisar('Há personagens usando esse pacote'); return; }
    estado.pacotesImportados = estado.pacotesImportados.filter(p => p.id !== remover);
    juntarPacotes();
    if (!pacotes[remover] && estado.pacoteAtivo === remover) estado.pacoteAtivo = Object.keys(pacotes)[0];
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
  delete p._embutido; delete p._galeria;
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

// Modo secreto: vale para a mesa em que foi ligado, até desligar.
const modoSecreto = () => online() && estado.secreta === NUVEM.mesa.id;

// "secreta" vazio segue o modo: rolagens vão em segredo quando ele está ligado
function postar(msg, secreta = msg.tipo === 'rolagem' && modoSecreto()) {
  if (secreta && online()) { postarSecreto(msg).catch(e => { console.warn('[secreta]', e); avisar('Não consegui mandar a rolagem secreta'); }); return; }
  if (online() && postarOnline(msg)) return;
  estado.chat.push({ id: novoId('m'), hora: Date.now(), ...msg });
  if (estado.chat.length > 300) estado.chat.splice(0, estado.chat.length - 300);
  mudou('chat');
}

// Rola uma expressão e manda para o chat. "personagem" dá as variáveis da ficha.
function rolarNoChat(expressao, rotulo, personagem, extra = {}, secreta = modoSecreto()) {
  const pac = pacoteDe(personagem);
  const vars = { ...(personagem ? calcularFicha(pac, personagem) : {}), ...extra };
  try {
    const r = rolar(expressao, vars);
    let marca = '';
    const ctx = contextoDados(r);
    if (r.rolagens.length && pac?.dados) {
      try { if (pac.dados.critico && avaliar(pac.dados.critico, ctx).total) marca = 'critico'; } catch { /* regra inválida */ }
      try { if (!marca && pac.dados.falha_critica && avaliar(pac.dados.falha_critica, ctx).total) marca = 'falha'; } catch { /* idem */ }
    }
    postar({
      tipo: 'rolagem', autor: personagem?.nome || nomeJogador(), rotulo: rotulo || '', expressao,
      total: r.total, detalhes: r.rolagens.map(descrever), marca, dados3d: codificar(r.rolagens),
    }, secreta);
    return { ...ctx, critico: marca === 'critico' ? 1 : 0 };
  } catch (e) {
    const texto = e instanceof ErroDeRolagem ? `Não consegui rolar "${expressao}": ${e.message}` : String(e);
    if (secreta && online()) avisar(texto); else postar({ tipo: 'erro', autor: nomeJogador(), texto });
  }
}

// o que a rolagem de ataque passa para a fórmula de dano (ex.: Fabula Ultima usa a rolagem alta)
function varsDoAtaque(c) {
  return { ataque_total: c.total, ataque_maior: c.maior, ataque_menor: c.menor, ataque_d1: c.d1 ?? 0, ataque_d2: c.d2 ?? 0, ataque_natural: c.natural, ataque_critico: c.critico ? 1 : 0 };
}

function quemVe(m) {
  if (m.de === m.para) return 'Só você vê';
  return m.de === NUVEM.user?.uid ? 'Só você e o mestre veem' : `Só você e ${NUVEM.membros.find(x => x.uid === m.de)?.nome || 'quem rolou'} veem`;
}

function renderSecreta() {
  const liga = modoSecreto(), b = $('#btn-secreta'), nota = $('#nota-secreta');
  b.hidden = !online();
  b.setAttribute('aria-pressed', liga);
  nota.hidden = !liga;
  nota.textContent = souMestre() ? '🔒 Rolagens secretas: só você vê' : '🔒 Rolagens secretas: só você e o mestre veem';
}

function renderChat() {
  const caixa = $('#chat-mensagens');
  const noFim = caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 40;
  // o que veio depois de uma rolagem que ainda está no ar ("levou 8 de dano") espera os dados caírem
  const noAr = estado.chat.findIndex(m => dados3d?.rolando(m));
  caixa.innerHTML = estado.chat.map((m, i) => {
    if (noAr >= 0 && i > noAr && m.tipo === 'sistema') return '';
    const hora = new Date(m.hora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (m.tipo === 'sistema') return `<div class="msg sistema">${m.privado ? '🔒 ' : ''}${esc(m.texto)}</div>`;
    if (m.privado && m.tipo !== 'rolagem') {
      const meu = m.de === NUVEM.user?.uid;
      const cab = m.tipo === 'entrega' ? (meu ? `Entrega para ${m.paraNome}` : `Entrega de ${m.autor}`) : (meu ? `Sussurro para ${m.paraNome}` : `Sussurro de ${m.autor}`);
      return `<div class="msg privado"><span class="hora">${hora}</span><div class="autor">${esc(cab)}</div>
        ${m.tipo === 'entrega' ? `<b>${esc(m.titulo)}</b> <button class="chip" data-ver-entrega="${esc(m.id)}">Ver</button>${m.texto ? '<br>' : ''}` : ''}${esc(m.texto)}</div>`;
    }
    if (dados3d?.rolando(m)) return `<div class="msg rolagem rolando"><span class="hora">${hora}</span><div class="autor">${esc(m.autor)}</div><div class="rotulo">${esc(m.rotulo || m.expressao)} · rolando…</div></div>`;
    if (m.tipo === 'rolagem') {
      const det = m.detalhes.map(d => esc(d).replace(/~([^~]+)~/g, '<s>$1</s>')).join('<br>');
      return `<div class="msg rolagem ${m.marca || ''} ${m.privado ? 'privado' : ''}">
        <span class="hora">${hora}</span><div class="autor">${esc(m.autor)}</div>
        ${m.privado ? `<div class="quem-ve">🔒 ${esc(quemVe(m))}</div>` : ''}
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
  const sel = $('#falar-como'), atual = estado.falarComo;
  sel.innerHTML = `<option value="">${esc(nomeJogador())}</option>` +
    estado.personagens.map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('');
  sel.value = estado.personagens.some(p => p.id === atual) ? atual : '';
  renderAtalhos();
}
const personagemFalando = () => estado.personagens.find(p => p.id === $('#falar-como').value);
function falarComo(id) { estado.falarComo = id; mudou('falar'); renderFalarComo(); }
$('#falar-como').addEventListener('change', (e) => falarComo(e.target.value));

// ---------- Atalhos de rolagem: os do personagem em "falar como", acima dos dados ----------
const possoEditar = (p) => !p?.dono || p.dono === NUVEM.user?.uid || souMestre();

function renderAtalhos() {
  const p = personagemFalando(), lista = atalhosDe(p || estado);
  $('#atalhos-chat').innerHTML = htmlAtalhos(lista);
  $('#atalhos-chat').hidden = !lista.length;
  $('#btn-atalhos').hidden = !possoEditar(p);
}
function rolarAtalho(id, p) {
  const a = atalhosDe(p || estado).find(x => x.id === id);
  if (!a) return;
  const c = rolarNoChat(a.formula, a.nome, p);
  if (a.dano && c) rolarNoChat(a.dano, a.nome + ': dano', p, varsDoAtaque(c));
}
function abrirAtalhos(p) {
  // quem cria atalhos na ficha sem ter escolhido "falar como" passa a falar com ela, para os botões aparecerem no chat
  editarAtalhos(p?.id, { pacoteDe, aoSalvar: () => { if (p && !personagemFalando()) falarComo(p.id); } });
}
$('#atalhos-chat').addEventListener('click', (e) => { if (e.target.dataset.atalho) rolarAtalho(e.target.dataset.atalho, personagemFalando()); });

$('#chat-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const entrada = $('#chat-texto');
  const texto = entrada.value.trim();
  if (!texto) return;
  entrada.value = '';
  const m = texto.match(/^\/(rs|r|roll|rolar)\s+(.+)$/i);
  if (m) {
    // "/r 1d20+5 # Ataque" usa o que vem depois de # como rótulo
    const [expr, rotulo] = m[2].split('#').map(s => s.trim());
    rolarNoChat(expr, rotulo, personagemFalando(), {}, m[1].toLowerCase() === 'rs' || undefined);
  } else if (/^\/(w|s|sussurro)\s/i.test(texto)) {
    sussurroDoChat(texto.replace(/^\/\S+\s+/, ''));
  } else if (/^\/(ajuda|help)$/i.test(texto)) {
    postar({ tipo: 'sistema', texto: 'Rolagens: /r 1d20+5, /r 4d6kh3, /r 2d6! (explode), /r 6d10>=7 (sucessos), /r d%, /r 4dF, /r 2d[0,1,1,2]. Use # para dar nome: /r 1d20+3 # Ataque. Com um personagem em "falar como", use os campos da ficha: /r 1d20+{mod_forca}. Numa mesa online: /w Nome mensagem manda um sussurro, e /rs 1d20+5 rola em segredo (só você e o mestre veem).' });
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
  .map(d => `<button data-dado="${d}">${d}</button>`).join('') + '<button data-dado="limpar" title="Limpar o chat">🧹</button><button id="btn-atalhos" title="Criar e mudar seus atalhos de rolagem">★ Atalhos</button><button id="btn-dados3d" title="Ver os dados rolarem pela mesa, só neste aparelho">Dados 3D</button><button id="btn-secreta" aria-pressed="false" title="Rolar em segredo: só você e o mestre veem" hidden>🔒 Secreta</button>';
$('#btn-secreta').addEventListener('click', () => { estado.secreta = modoSecreto() ? '' : NUVEM.mesa.id; mudou('secreta'); renderSecreta(); });
$('#btn-atalhos').addEventListener('click', () => abrirAtalhos(personagemFalando()));
$('#btn-dados3d').addEventListener('click', () => avisar(dados3d.alternar() ? 'Dados 3D ligados neste aparelho' : 'Dados 3D desligados neste aparelho'));
const renderBotao3d = () => $('#btn-dados3d').setAttribute('aria-pressed', dados3d.ligado());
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
  if (estado.tutorialFicha !== false) iniciarTutorial();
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

// no celular o painel de abas cobre a ficha, então ele fecha quando a ficha abre
function abrirFicha(id) { if (fichaAberta !== id) fecharTutorial(); fichaAberta = id; mostrarPainel(false); renderFicha(); }
function fecharFicha() { fichaAberta = null; $('#ficha').hidden = true; fecharTutorial(); }

// ---------- Tutorial da ficha: um passo por parte da ficha, com o texto do sistema ----------
let tutorial = null; // { passos, i }
function passosTutorial(pac) {
  const F = pac.ficha;
  const meio = F.tutorial?.length ? F.tutorial
    : (F.secoes || []).map(sec => ({ secao: sec.titulo, texto: sec.texto || `Preencha "${sec.titulo}".` }));
  return [
    { texto: `Vamos montar sua ficha de ${pac.nome}, passo a passo. Cada passo destaca a parte da ficha que você preenche. Os valores calculados (como vida e defesa) se atualizam sozinhos quando você muda os números.` },
    ...meio,
    { texto: 'Pronto! Os botões de teste e de ataque rolam no chat. Para levar o personagem ao mapa, use ◉ na lista de Fichas. No Manual, os botões "Pôr na ficha" preenchem esta ficha para você. Reabra este guia quando quiser pelo botão ? no topo da ficha.' },
  ];
}
function iniciarTutorial() {
  const p = estado.personagens.find(x => x.id === fichaAberta);
  if (!p) return;
  tutorial = { passos: passosTutorial(pacoteDe(p)), i: 0 };
  mostrarTutorial(true);
}
function fecharTutorial() {
  tutorial = null;
  $('#tutorial-ficha')?.remove();
  document.querySelectorAll('#ficha .tut-alvo').forEach(e => e.classList.remove('tut-alvo'));
}
function marcarTutorial(rolar = false) {
  document.querySelectorAll('#ficha .tut-alvo').forEach(e => e.classList.remove('tut-alvo'));
  const passo = tutorial?.passos[tutorial.i];
  if (!passo?.secao) { if (rolar) $('#ficha').scrollTop = 0; return; }
  const alvo = [...document.querySelectorAll('#ficha section[data-secao]')].find(e => e.dataset.secao === passo.secao);
  if (!alvo) return;
  alvo.classList.add('tut-alvo');
  if (rolar) alvo.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function mostrarTutorial(rolar = false) {
  if (!tutorial) return;
  let el = $('#tutorial-ficha');
  if (!el) { el = document.createElement('div'); el.id = 'tutorial-ficha'; el.className = 'tutorial-ficha'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Como preencher a ficha'); document.body.append(el); }
  const { passos, i } = tutorial, passo = passos[i];
  el.innerHTML = `
    <div class="tut-topo"><strong>${esc(passo.secao || (i === 0 ? 'Como preencher a ficha' : 'Tudo certo'))}</strong><small>${i + 1} de ${passos.length}</small><button data-tut="fechar" aria-label="Fechar guia">✕</button></div>
    <p>${esc(passo.texto).replace(/\n/g, '<br>')}</p>
    <div class="tut-acoes">
      <label class="ajuda"><input type="checkbox" data-tut="auto" ${estado.tutorialFicha === false ? 'checked' : ''}> Não abrir sozinho em fichas novas</label>
      <span>${i > 0 ? '<button data-tut="voltar">Voltar</button>' : ''}
      <button class="primario" data-tut="${i < passos.length - 1 ? 'proximo' : 'fechar'}">${i < passos.length - 1 ? 'Próximo' : 'Concluir'}</button></span>
    </div>`;
  marcarTutorial(rolar);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tut]');
  if (!b || !tutorial) return;
  const acao = b.dataset.tut;
  if (acao === 'fechar') fecharTutorial();
  else if (acao === 'proximo') { tutorial.i++; mostrarTutorial(true); }
  else if (acao === 'voltar') { tutorial.i--; mostrarTutorial(true); }
});
document.addEventListener('change', (e) => {
  if (e.target.dataset?.tut === 'auto') { estado.tutorialFicha = !e.target.checked; mudou('config'); }
});

function renderFicha() {
  const el = $('#ficha');
  const p = estado.personagens.find(x => x.id === fichaAberta);
  if (!p) { el.hidden = true; return; }
  const pac = pacoteDe(p);
  if (!pac) { el.hidden = false; el.innerHTML = `<p>O pacote "${esc(p.pacote)}" não está instalado.</p><button data-fechar>Fechar</button>`; return; }
  const v = calcularFicha(pac, p);
  const deOutro = p.dono && NUVEM.user && p.dono !== NUVEM.user.uid;
  const foco = document.activeElement?.dataset?.campo;
  const F = pac.ficha;

  // um item da ficha (atributo, campo calculado ou recurso) em HTML
  const atributo = (a) => {
    const val = p.valores[a.id];
    if (a.tipo === 'caixa') return `<label class="ficha-campo caixa"><input type="checkbox" data-campo="${a.id}" ${val ? 'checked' : ''}>${esc(a.nome)}</label>`;
    if (a.tipo === 'area') return `<label class="ficha-campo largo">${esc(a.nome)}<textarea data-campo="${a.id}" rows="${a.linhas || 3}" placeholder="${esc(a.dica || '')}">${esc(val)}</textarea></label>`;
    let input;
    if (a.tipo === 'texto') input = `<input data-campo="${a.id}" value="${esc(val)}" placeholder="${esc(a.dica || '')}">`;
    else if (a.tipo === 'lista') input = `<select data-campo="${a.id}">${(a.opcoes || []).map(o => `<option value="${esc(valorOpcao(o))}" ${String(valorOpcao(o)) === String(val) ? 'selected' : ''}>${esc(nomeOpcao(o))}</option>`).join('')}</select>`;
    else input = `<input type="number" data-campo="${a.id}" value="${esc(val)}" ${a.min !== undefined ? `min="${a.min}"` : ''} ${a.max !== undefined ? `max="${a.max}"` : ''} ${a.passo ? `step="${a.passo}"` : ''}>`;
    return `<label class="ficha-campo ${a.largo ? 'largo' : ''}">${esc(a.nome)}${input}</label>`;
  };
  const recurso = (c) => {
    const max = v[`${c.id}_max`] ?? 0, atual = p.recursos[c.id] ?? 0;
    const frac = max > 0 ? Math.max(0, Math.min(1, atual / max)) : 0;
    const limite = c.alerta ? Number(v[c.alerta]) : NaN;
    return `<div class="recurso ${!isNaN(limite) && atual <= limite ? 'alerta' : ''}"><div class="nome">${esc(c.nome)}${!isNaN(limite) ? ` <small>(crise ${limite})</small>` : ''}
      <div class="barra"><i style="width:${frac * 100}%"></i></div></div>
      <button data-rec="${c.id}" data-delta="-1">−</button>
      <input type="number" data-recurso="${c.id}" value="${esc(atual)}">
      <span>/ ${esc(max)}</span>
      <button data-rec="${c.id}" data-delta="1">+</button></div>`;
  };
  const calculado = (c) => `<div class="ficha-campo calc">${esc(c.nome)}<output>${esc(fmtNum(v[c.id]))}</output></div>`;
  const itemHtml = (id) => {
    const a = F.atributos.find(x => x.id === id); if (a) return atributo(a);
    const c = (F.campos || []).find(x => x.id === id); if (!c) return '';
    return c.tipo === 'recurso' ? recurso(c) : calculado(c);
  };
  const blocos = {
    municao: () => F.municoes?.length ? `<div class="ficha-grade">${F.municoes.map(m =>
      `<label class="ficha-campo">${esc(m.nome)}<input type="number" min="0" data-municao="${esc(m.id)}" value="${esc(p.municao?.[m.id] ?? 0)}"></label>`).join('')}</div>` : '',
    ataques: () => F.ataques?.length ? `<div class="rolagens">${F.ataques.map((a, i) =>
      `<button data-atk-ficha="${i}" title="${esc(a.ataque)}${a.dano ? ' · dano ' + esc(a.dano) : ''}">${esc(a.nome)}${a.alcance ? ` · ${a.alcance} m` : ''}</button>`).join('')}</div>
      <p class="ajuda">Para atacar alguém no mapa, selecione o token e escolha o ataque.</p>` : '',
    rolagens: () => F.rolagens?.length ? `<div class="rolagens">${F.rolagens.map((r, i) =>
      `<button data-rolar="${i}" title="${esc(r.formula)}">${esc(r.nome)}</button>`).join('')}</div>` : '',
    condicoes: () => pac.condicoes?.length ? `<div class="condicoes">${pac.condicoes.map(c =>
      `<button class="chip ${p.condicoes.includes(c.id) ? 'ligado' : ''}" data-cond="${esc(c.id)}" title="${esc(c.efeito || '')}">${esc(c.nome)}</button>`).join('')}</div>` : '',
    notas: () => `<textarea data-notas>${esc(p.notas)}</textarea>`,
  };

  const secao = (titulo, corpo, cls = '') => corpo ? `<section class="${cls}" data-secao="${esc(titulo || '')}">${titulo ? `<h3>${esc(titulo)}</h3>` : ''}${corpo}</section>` : '';
  const meusAtalhos = atalhosDe(p), editavel = possoEditar(p);
  let html = htmlNivel(pac, p, editavel);
  html += meusAtalhos.length || editavel ? `<section class="ficha-atalhos"><h3>Atalhos</h3><div class="rolagens">${htmlAtalhos(meusAtalhos)}
    ${editavel ? `<button data-editar-atalhos>${meusAtalhos.length ? '✎ Mudar' : '★ Criar atalho de rolagem'}</button>` : ''}</div></section>` : '';
  for (const sec of secoesDaFicha(pac)) {
    let corpo = '';
    if (sec.itens.length) corpo += `<div class="ficha-grade" ${sec.colunas ? `style="grid-template-columns:repeat(${sec.colunas},minmax(0,1fr))"` : ''}>${sec.itens.map(itemHtml).join('')}</div>`;
    if (sec.recursos.length) corpo += `<div class="recursos">${sec.recursos.map(itemHtml).join('')}</div>`;
    if (sec.bloco) corpo += blocos[sec.bloco]();
    if (sec.texto) corpo += `<p class="ajuda">${esc(sec.texto)}</p>`;
    html += secao(sec.titulo, corpo, sec.destaque ? 'destaque' : '');
  }

  el.hidden = false;
  el.innerHTML = `
    <div class="ficha-topo">
      <button class="retrato" data-retrato title="Escolher retrato">${p.retrato ? `<img src="${esc(p.retrato)}" alt="">` : '🖼'}</button>
      <div class="ficha-titulo"><input id="ficha-nome" value="${esc(p.nome)}" aria-label="Nome do personagem"><small>${esc(pac.nome)}</small></div>
      <button data-pdf title="Baixar a ficha em PDF, para imprimir ou guardar" aria-label="Baixar a ficha em PDF">PDF</button>
      <button data-tutorial title="Como preencher esta ficha" aria-label="Como preencher esta ficha">?</button>
      <button data-fechar title="Fechar">✕</button>
    </div>
    ${html}
    ${pac.aviso_ficha ? `<p class="ajuda aviso-licenca">${esc(pac.aviso_ficha)}</p>` : ''}
    ${deOutro && !souMestre() ? '' : `<div class="linha-acoes"><button class="perigo" data-apagar>${deOutro ? 'Tirar da mesa' : 'Apagar personagem'}</button></div>`}`;
  if (foco) { const f = el.querySelector(`[data-campo="${foco}"]`); f?.focus(); }
  if (tutorial) marcarTutorial();
  comeco?.fez('ficha');
}

function fmtNum(n) { return typeof n === 'number' ? (Number.isInteger(n) ? n : n.toFixed(1)) : n; }

$('#ficha').addEventListener('click', (e) => {
  const p = estado.personagens.find(x => x.id === fichaAberta);
  if (!p) return;
  const d = e.target.dataset;
  if ('fechar' in d) fecharFicha();
  else if ('tutorial' in d) iniciarTutorial();
  else if ('pdf' in d) baixarPdf(p, e.target);
  else if (d.atalho) rolarAtalho(d.atalho, p);
  else if ('editarAtalhos' in d) abrirAtalhos(p);
  else if ('subirNivel' in d) abrirGuiaDeNivel(p.id, { pacoteDe, rolarNoChat, avisar });
  else if ('desfazerNivel' in d) { if (confirmarDuasVezes(e.target)) desfazerSubida(pacoteDe(p), p, avisar); }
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
    const c = rolarNoChat(a.ataque, a.nome, p);
    if (a.dano && c) rolarNoChat(a.dano, a.nome + ': dano', p, varsDoAtaque(c));
  } else if (d.rolar !== undefined) {
    const r = pacoteDe(p).ficha.rolagens[Number(d.rolar)];
    rolarNoChat(r.formula, r.nome, p);
  } else if (d.cond) {
    p.condicoes = p.condicoes.includes(d.cond) ? p.condicoes.filter(c => c !== d.cond) : [...p.condicoes, d.cond];
    mudou('personagens');
  } else if ('apagar' in d) {
    if (!confirmarDuasVezes(e.target)) return;
    fecharFicha();
    apagarPersonagem(p);
  }
});

async function baixarPdf(p, botao) {
  botao.disabled = true;
  try {
    const deOutro = p.dono && p.dono !== NUVEM.user?.uid;
    if (!await baixarFichaPdf(pacoteDe(p), p, deOutro ? p.jogador : estado.jogador.trim())) avisar('O app de Android não salva arquivos. Abra o Lumen no Chrome para baixar o PDF.');
  } catch (e) { console.error('PDF da ficha', e); avisar('Não consegui gerar o PDF desta ficha'); }
  botao.disabled = false;
}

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

const NOMES_SECAO = { itens: 'Itens', magias: 'Magias e feitiços', monstros: 'Monstros', classes: 'Classes', poderes: 'Poderes de classe', heroicos: 'Poderes heroicos', qualidades: 'Características de itens raros' };
const NOMES_CAMPO = { tipo: 'Tipo', classe: 'Classe', categoria: 'Categoria', requisito: 'Requisitos', beneficio: 'Benefícios iniciais', poderes: 'Poderes', np: 'NP máximo',
  pm: 'PM', alvo: 'Alvo', duracao: 'Duração', precisao: 'Precisão', dano: 'Dano', cura: 'Cura', maos: 'Mãos', distancia: 'Alcance', alcance: 'Alcance', armadura: 'Armadura',
  custo: 'Custo', defesa: 'Defesa', defesa_m: 'Def. Mágica', iniciativa: 'Iniciativa', vida: 'Vida', ataque: 'Ataque', municao: 'Munição', livro: 'Livro' };

// personagem que recebe o que vem do Manual: a ficha aberta, senão o "falar como", senão o primeiro seu
function personagemAlvo() {
  return estado.personagens.find(p => p.id === fichaAberta) || personagemFalando()
    || estado.personagens.find(p => (!p.dono || p.dono === NUVEM.user?.uid) && p.pacote === estado.pacoteAtivo);
}
// aplica um item do Manual na ficha: { campo: valor } troca, { '+campo': n } soma, { '<<campo': texto } acrescenta uma linha
function aplicarNaFicha(p, mudancas) {
  aplicarMudancas(p.valores, mudancas);
  // recursos novos começam cheios até o máximo novo
  const v = calcularFicha(pacoteDe(p), p);
  for (const c of pacoteDe(p).ficha.campos || []) if (c.tipo === 'recurso' && (p.recursos[c.id] ?? 0) > v[`${c.id}_max`]) p.recursos[c.id] = v[`${c.id}_max`];
  mudou('personagens');
}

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
          ${i.cura ? `<button data-comp-rolar="${esc(i.cura)}" data-rotulo="${esc(i.nome)}: cura">Rolar cura</button>` : ''}
          ${i.ataque ? `<button data-comp-rolar="${esc(i.ataque)}" data-rotulo="${esc(i.nome)}: ataque">Rolar ataque</button>` : ''}
          ${secao === 'monstros' ? `<button data-comp-token="${esc(i.id || i.nome)}">Colocar no mapa</button>` : ''}
          ${i.aplicar ? Object.keys(i.aplicar).map(op => `<button class="primario" data-comp-aplicar="${esc(secao)}|${esc(i.id)}|${esc(op)}">${esc(op === 'Aprender' || op === 'Vestir' ? op : 'Pôr na ficha: ' + op)}</button>`).join('') : ''}
        </div></details>`).join('')}</div>`;
  }).join('');
  const alvo = personagemAlvo();
  const topo = (pac?.aviso_ficha ? `<p class="ajuda aviso-licenca">${esc(pac.aviso_ficha)}${pac.link_licenca ? ` <a href="${esc(pac.link_licenca)}" target="_blank" rel="noopener">Ver a licença</a>` : ''}</p>` : '')
    + (Object.values(comp).some(l => l.some(i => i.aplicar)) ? `<p class="ajuda">${alvo ? `Os botões “Pôr na ficha” vão para <b>${esc(alvo.nome)}</b>.` : 'Crie um personagem na aba Fichas para usar os botões “Pôr na ficha”.'}</p>` : '');
  $('#lista-compendio').innerHTML = topo + (html || '<p class="ajuda">Nada no manual deste pacote.</p>');
}
$('#busca-compendio').addEventListener('input', renderCompendio);
$('#lista-compendio').addEventListener('click', (e) => {
  const d = e.target.dataset;
  if (d.compRolar) rolarNoChat(d.compRolar, d.rotulo, personagemFalando());
  if (d.compAplicar) {
    const [secao, id, op] = d.compAplicar.split('|');
    const item = (pacoteAtivo()?.compendio?.[secao] || []).find(x => x.id === id);
    const p = personagemAlvo();
    if (!p) { avisar('Crie um personagem primeiro (aba Fichas)'); return; }
    if (p.pacote !== estado.pacoteAtivo) { avisar(`${p.nome} é de outro sistema`); return; }
    aplicarNaFicha(p, item.aplicar[op]);
    avisar(`${item.nome} foi para a ficha de ${p.nome}`);
  }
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
  comeco?.revelar(nome);
  $$('.abas [data-aba]').forEach(x => x.classList.toggle('ativo', x.dataset.aba === nome));
  $$('.aba-conteudo').forEach(x => { x.hidden = x.id !== `aba-${nome}`; });
}
$$('.abas [data-aba]').forEach(b => b.addEventListener('click', () => irParaAba(b.dataset.aba)));

// numa mesa online, quem não é mestre não vê as ferramentas de mestre
function aplicarPapel() {
  const j = souJogador();
  document.body.classList.toggle('jogador', j);
  document.body.classList.toggle('online', online());
  if (online()) comeco.revelar('online', 'combate');
  if (j && ['montar', 'mestre'].includes($('.abas .ativo')?.dataset.aba)) irParaAba('chat');
  if (j && ['desenho', 'nevoa'].includes(mesa.st.modo)) $('[data-modo="mover"]').click();
  $('#selo-online').hidden = !online();
  $('#selo-online').textContent = online() ? `● ${NUVEM.mesa.nome}` : '';
  renderSecreta();
  mesa.desenhar();
}

// painel de abas do celular (no PC ele fica sempre visível e isto não muda nada)
function mostrarPainel(aberto) {
  document.body.classList.toggle('painel-aberto', aberto);
  $('#btn-painel').setAttribute('aria-expanded', aberto);
  $('#btn-painel').textContent = aberto ? '✕ Fechar painel' : '💬 Painel';
}
$('#btn-painel').addEventListener('click', () => mostrarPainel(!document.body.classList.contains('painel-aberto')));

$('#nome-jogador').value = estado.jogador;
$('#nome-jogador').addEventListener('change', (e) => { estado.jogador = e.target.value.trim(); mudou('jogador'); });

dados3d = iniciarDados3d(); // antes do ouvir() de baixo: decide o que rola antes de o chat ser desenhado
renderBotao3d();
ouvir((ev) => {
  if (ev.tipo === 'dados3d') renderBotao3d();
  if (ev.tipo === 'erro-salvar') { avisar('O navegador ficou sem espaço. Tente uma imagem de fundo menor.'); return; }
  if (ev.tipo === 'chat') renderChat();
  if (ev.tipo === 'pacote') { juntarPacotes(); renderPacotes(); renderCompendio(); renderFicha(); }
  if (ev.tipo === 'personagens') { renderPersonagens(); renderFalarComo(); renderFicha(); painelOnline?.render(); }
  if (ev.tipo === 'atalhos') renderAtalhos();
  if (ev.tipo === 'jogador') { renderFalarComo(); if (document.activeElement !== $('#nome-jogador')) $('#nome-jogador').value = estado.jogador; }
  mapa.aoMudar(ev.tipo);
  mestre.aoMudar(ev.tipo);
});

// ---------- Mesa de demonstração ----------
const fecharPainel = () => { if (document.body.classList.contains('painel-aberto')) $('#btn-painel').click(); };

function abrirDemo() {
  if (online()) { avisar('Saia da mesa online antes de abrir a demonstração'); return; }
  mesa.selecionar([]); fecharFicha(); fecharPainel();
  entrarDemo(pacotes[PACOTE_DEMO]);
  irParaAba('chat'); comeco.irPara(0); mesa.enquadrar();
  // no celular o mapa inteiro deixa os tokens pequenos demais para o dedo
  if (matchMedia('(max-width: 760px)').matches) for (let i = 0; i < 3; i++) mesa.zoom(1);
}
function fecharDemo() {
  if (!estado.demo) return;
  mesa.selecionar([]);
  if (estado.personagens.find(p => p.id === fichaAberta)?.demo) fecharFicha();
  sairDemo();
  comeco.render(); mesa.enquadrar();
}

await carregarPacotes();
const mapa = iniciarMapa({
  pacoteAtivo, pacoteDe, postar, rolarNoChat, abrirFicha, avisar, nomeJogador,
  jogador: souJogador,
  podeMexer: (t) => !online() || podeMexer(t),
  nomePublico, baixarImagem, modoSecreto, minhaVez,
  aoSinal: (x, y) => { if (online()) enviarSinal(x, y); },
  vidaDeOutro, pedirDano,
});
const mesa = mapa.mesa;
const mestre = iniciarMestre({ postar, avisar, pacoteAtivo, mapa });
painelOnline = iniciarOnline({ avisar, pacoteAtivo, irParaChat: (texto) => { irParaAba('chat'); mostrarPainel(true); const i = $('#chat-texto'); i.value = texto; i.focus(); } });
aoMudarNuvem((ev) => {
  if (typeof ev === 'object' && ev.sinal) { mesa.sinal(ev.sinal.x, ev.sinal.y, '#7fd1ff', true); return; }
  if (typeof ev === 'object' && ev.dano) { mapa.receberDano(ev.dano); return; }
  if (typeof ev === 'object' && ev.entrega) { avisar(`${ev.entrega.autor} entregou algo para você`); return; }
  if (ev === 'mesa' || ev === 'conta' || ev === 'membros') { aplicarPapel(); renderPersonagens(); }
});
comeco = iniciarComeco({ fecharFicha, sairDemo: () => { fecharDemo(); avisar('Demonstração encerrada'); } });
aoMudarNuvem((ev) => {
  // uma mesa online começa com o mapa da pessoa, não com o da demonstração
  if (ev === 'vai-abrir-mesa') { fecharDemo(); return; }
  // quem entra com uma conta que já tinha dados não é novo: mostra todas as abas
  if (ev === 'conta-nova' && estado.comeco) { estado.comeco.conta = NUVEM.user.uid; mudou('comeco'); return; }
  if (ev === 'conta-antiga') { if (estado.comeco?.conta !== NUVEM.user.uid) comeco.liberarTudo(); return; }
});
iniciarVez({ avisar, som: await iniciarSom({ avisar }) });
iniciarNuvem();
const comunidade = iniciarComunidade({
  avisar, baixar, embutido: (id) => !!pacotes[id]?._embutido, pacoteAtivo,
  instalar: (p) => {
    estado.pacotesImportados = estado.pacotesImportados.filter(x => x.id !== p.id).concat(p);
    if (!online()) estado.pacoteAtivo = p.id; // numa mesa online o sistema é o da mesa
    mudou('pacote');
  },
});
$('#btn-galeria').addEventListener('click', comunidade.abrirGaleria);
const menu = iniciarMenu({ abrirFicha,
  abrirGaleria: comunidade.abrirGaleria, abrirSugestoes: comunidade.abrirSugestoes,
  // no celular a aba escolhida só aparece com o painel aberto; em "Mapa novo" o que interessa é o mapa
  irParaAba: (nome) => { irParaAba(nome); mostrarPainel(nome !== 'montar'); },
  pacotes: () => Object.values(pacotes), avisar, abrirDemo, novoMapa: (p) => { fecharDemo(); mapa.novoMapa(p); },
  usarPacote: (id) => { if (estado.pacoteAtivo !== id) { estado.pacoteAtivo = id; mudou('pacote'); } },
});
renderPacotes();
renderChat();
renderPersonagens();
renderFalarComo();
renderCompendio();
if (!estado.chat.length) postar({ tipo: 'sistema', texto: 'Bem-vindo ao Lumen. Digite /ajuda para ver como rolar dados.' });

// links especiais: ?demo abre a demonstração; quem é novo e chegou por um convite vai direto para o login
const link = new URLSearchParams(location.search);
if (link.has('demo')) { history.replaceState(null, '', location.pathname); menu.fechar(); abrirDemo(); }
else if (link.get('mesa') && estado.comeco) { irParaAba('online'); if (!document.body.classList.contains('painel-aberto')) $('#btn-painel').click(); }

iniciarAtualizar({ avisar, antesDeRecarregar: pausarMesa });

// App instalável: registra o service worker quando o site é servido por http(s).
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.lumenNativo) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Service worker não registrado', e));
}
