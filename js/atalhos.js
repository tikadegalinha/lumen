// Lumen: atalhos de rolagem. São do jogador, não do pacote: ficam no personagem (e vão com ele para a conta
// e para a mesa) ou, para quem fala sem personagem, só neste aparelho.
// Um atalho é { id, nome, formula, dano? }.
import { rolar } from './dice.js';
import { calcularFicha, valorOpcao, VARS_ATAQUE } from './pack.js';
import { estado, mudou, novoId } from './store.js';
import { janela } from './biblioteca.js';

export const MAX_ATALHOS = 24;
const MAX_NOME = 40, MAX_FORMULA = 200;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// a ficha pode ter vindo de outra pessoa: só passa o que tem o formato certo
export const atalhosDe = (dono) => (Array.isArray(dono?.atalhos) ? dono.atalhos : [])
  .filter(a => a && typeof a.id === 'string' && typeof a.nome === 'string' && typeof a.formula === 'string').slice(0, MAX_ATALHOS);

// Devolve o texto do problema, ou '' se o atalho pode ser salvo. "vars" são os valores da ficha.
export function problemaNoAtalho({ nome, formula, dano }, vars = {}) {
  if (!nome) return 'Dê um nome ao atalho.';
  if (!formula) return 'Escreva a rolagem, como 1d20+5.';
  const doAtaque = Object.fromEntries(VARS_ATAQUE.map(k => [k, 6]));
  for (const [oque, f, vs] of [['a rolagem', formula, vars], ['o dano', dano, { ...vars, ...doAtaque }]]) {
    if (!f) continue;
    try { rolar(f, vs); }
    catch (e) {
      const campo = e.message.match(/^Valor desconhecido: (.+)$/)?.[1];
      if (campo) return Object.keys(vars).length ? `Não achei "${campo}" na ficha. Confira ${oque}.` : `"${campo}" é um valor de ficha. Escolha um personagem em "falar como" para usá-lo.`;
      return `Não entendi ${oque}: ${e.message}`;
    }
  }
  return '';
}

export const htmlAtalhos = (lista) => lista.map(a =>
  `<button data-atalho="${esc(a.id)}" title="${esc(a.formula)}${a.dano ? ' · dano ' + esc(a.dano) : ''}">${esc(a.nome)}</button>`).join('');

// valores da ficha que servem numa rolagem
function camposNumericos(pac) {
  const F = pac.ficha;
  return [
    ...F.atributos.filter(a => !['texto', 'area'].includes(a.tipo) && (a.tipo !== 'lista' || (a.opcoes || []).every(o => valorOpcao(o) !== '' && !isNaN(Number(valorOpcao(o)))))),
    ...(F.campos || []).filter(c => !c.oculto),
  ];
}

// Janela para criar, mudar, ordenar e apagar. "cid" vazio: atalhos sem personagem.
export function editarAtalhos(cid, { pacoteDe, aoSalvar } = {}) {
  // a sincronização pode trocar o objeto do personagem enquanto a janela está aberta, então procura toda vez
  const dono = () => (cid ? estado.personagens.find(p => p.id === cid) : estado);
  const p = cid ? dono() : null;
  if (cid && !p) return;
  const pac = p && pacoteDe(p), F = pac?.ficha;
  const prontas = F ? [
    ['Rolagens', (F.rolagens || []).map(r => ({ nome: r.nome, formula: r.formula }))],
    ['Ataques', (F.ataques || []).map(a => ({ nome: a.nome, formula: a.ataque, dano: a.dano }))],
  ] : [];
  const todas = prontas.flatMap(([, l]) => l);
  let editando = null, ultimo = 'formula', i = 0;

  const j = janela(`<div class="janela-topo"><h2>Atalhos de ${esc(p ? p.nome : 'rolagem')}</h2><button data-fechar-janela aria-label="Fechar">✕</button></div>
    <ul class="lista" data-at-lista></ul>
    <form class="bloco" data-at-form autocomplete="off">
      <h3 data-at-titulo></h3>
      ${todas.length ? `<label class="rot">Copiar uma rolagem da ficha<select data-at-copiar><option value="">Escolher…</option>${prontas.filter(([, l]) => l.length).map(([g, l]) =>
        `<optgroup label="${g}">${l.map(r => `<option value="${i++}">${esc(r.nome)}</option>`).join('')}</optgroup>`).join('')}</select></label>` : ''}
      <label class="rot">Nome do botão<input name="nome" maxlength="${MAX_NOME}" placeholder="Espada longa"></label>
      <label class="rot">Rolagem<input name="formula" maxlength="${MAX_FORMULA}" placeholder="1d20+5" autocapitalize="off" spellcheck="false"></label>
      <label class="rot">Dano (opcional, rola logo depois)<input name="dano" maxlength="${MAX_FORMULA}" placeholder="1d8+3" autocapitalize="off" spellcheck="false"></label>
      ${p ? `<label class="rot">Usar um valor da ficha<select data-at-campo><option value="">Escolher…</option>${camposNumericos(pac).map(c => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('')}</select></label>
        <p class="ajuda">O atalho acompanha a ficha: se o valor mudar, a rolagem muda junto.</p>` : '<p class="ajuda">Estes atalhos ficam só neste aparelho. Para usar os valores de uma ficha, abra a ficha e crie os atalhos nela.</p>'}
      <p class="erro-atalho" role="alert" hidden></p>
      <div class="linha-acoes"><button type="submit" class="primario">Salvar atalho</button><button type="button" data-at-cancelar hidden>Cancelar</button></div>
    </form>`, { largura: 520 });
  const $ = (s) => j.el.querySelector(s), form = $('[data-at-form]');

  const avisarErro = (t) => { const e = $('.erro-atalho'); e.textContent = t; e.hidden = !t; };
  const guardar = (lista) => { dono().atalhos = lista; mudou(cid ? 'personagens' : 'atalhos'); render(); };
  function preencher(a) {
    for (const k of ['nome', 'formula', 'dano']) form.elements[k].value = a?.[k] ?? '';
    avisarErro('');
  }
  function editar(a) {
    editando = a?.id ?? null; preencher(a);
    $('[data-at-titulo]').textContent = a ? `Mudar "${a.nome}"` : 'Novo atalho';
    $('[data-at-cancelar]').hidden = !a;
    if ($('[data-at-copiar]')) $('[data-at-copiar]').value = '';
  }
  function render() {
    $('[data-at-lista]').innerHTML = atalhosDe(dono()).map((a, n) => `<li><span class="nome">${esc(a.nome)}<span class="sub">${esc(a.formula)}${a.dano ? ' · dano ' + esc(a.dano) : ''}</span></span>
      <button data-at-subir="${esc(a.id)}" title="Subir" aria-label="Subir ${esc(a.nome)}" ${n ? '' : 'disabled'}>↑</button>
      <button data-at-editar="${esc(a.id)}">Mudar</button>
      <button class="perigo" data-at-apagar="${esc(a.id)}" title="Apagar" aria-label="Apagar ${esc(a.nome)}">✕</button></li>`).join('')
      || '<li class="ajuda">Nenhum atalho ainda. Crie o primeiro abaixo.</li>';
  }

  j.el.addEventListener('focusin', (e) => { if (['formula', 'dano'].includes(e.target.name)) ultimo = e.target.name; });
  j.el.addEventListener('change', (e) => {
    if ('atCopiar' in e.target.dataset && e.target.value !== '') {
      const r = todas[Number(e.target.value)];
      preencher({ ...r, nome: r.nome.slice(0, MAX_NOME) });
    }
    if ('atCampo' in e.target.dataset && e.target.value) {
      const c = form.elements[ultimo], antes = c.value.trimEnd();
      c.value = antes + (antes && !/[-+*/(,]$/.test(antes) ? ' + ' : '') + `{${e.target.value}}`;
      e.target.value = ''; c.focus();
    }
  });
  j.el.addEventListener('click', (e) => {
    const d = e.target.dataset;
    if (!dono()) { j.fechar(); return; }
    const lista = atalhosDe(dono());
    if ('atCancelar' in d) editar(null);
    if (d.atEditar) { editar(lista.find(a => a.id === d.atEditar)); form.elements.nome.focus(); }
    if (d.atApagar) { if (editando === d.atApagar) editar(null); guardar(lista.filter(a => a.id !== d.atApagar)); }
    if (d.atSubir) {
      const n = lista.findIndex(a => a.id === d.atSubir);
      if (n > 0) { lista.splice(n - 1, 0, ...lista.splice(n, 1)); guardar(lista); }
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!dono()) { j.fechar(); return; }
    const novo = { id: editando || novoId('a') };
    for (const k of ['nome', 'formula', 'dano']) { const t = form.elements[k].value.trim(); if (t || k !== 'dano') novo[k] = t; }
    // aceita também o jeito do chat: "/r 1d20+5"
    novo.formula = novo.formula.replace(/^\/(r|roll|rolar)\s+/i, '');
    const lista = atalhosDe(dono()), n = lista.findIndex(a => a.id === novo.id);
    const problema = problemaNoAtalho(novo, p ? calcularFicha(pac, dono()) : {}) || (n < 0 && lista.length >= MAX_ATALHOS ? `Cabem até ${MAX_ATALHOS} atalhos. Apague um antes.` : '');
    if (problema) { avisarErro(problema); return; }
    if (n >= 0) lista[n] = novo; else lista.push(novo);
    guardar(lista); editar(null);
    aoSalvar?.();
  });
  render(); editar(null);
}
