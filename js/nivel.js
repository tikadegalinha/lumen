// Lumen: guia de subida de nível. Mostra um passo por vez, depois o que vai mudar na ficha,
// e só então aplica. As contas ficam em js/nivel-regras.js.
import { estado, mudou } from './store.js';
import { calcularFicha, nomeOpcao, valorOpcao } from './pack.js';
import { janela } from './biblioteca.js';
import { estadoNivel, passosDoNivel, montarNivel, aplicarNivel, desfazerNivel, escolhaDoBeneficio, meiaMelhoria } from './nivel-regras.js';

// textos copiados de PDF às vezes trazem marcas invisíveis, que a tela mostraria como quadradinhos
const esc = (s) => String(s ?? '').replace(/[\x00-\x09\x0b-\x1f]/g, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rascunhos = new Map(); // id do personagem -> escolhas; fechar a janela não perde nem deixa rolar de novo

// Faixa no topo da ficha. Vazia quando o sistema não tem níveis.
export function htmlNivel(pac, p, editavel) {
  const e = estadoNivel(pac, p);
  if (!e || !editavel || (!e.pode && !e.desfazer)) return '';
  return `<section class="ficha-nivel"><strong>Nível ${esc(e.atual)}</strong>
    ${e.pode ? `<button class="primario" data-subir-nivel>Subir para o nível ${esc(e.proximo)}</button>` : ''}
    ${e.desfazer ? `<button data-desfazer-nivel title="Voltar a ficha para o nível ${esc(e.desfazer.de)}">↶ Desfazer nível ${esc(e.desfazer.para)}</button>` : ''}</section>`;
}

export function desfazerSubida(pac, p, avisar) {
  if (!desfazerNivel(pac, p)) return;
  rascunhos.delete(p.id);
  mudou('personagens');
  avisar(`${p.nome} voltou ao nível ${estadoNivel(pac, p).atual}`);
}

export function abrirGuiaDeNivel(cid, { pacoteDe, rolarNoChat, avisar }) {
  // a sincronização pode trocar o objeto do personagem enquanto a janela está aberta, então procura toda vez
  const dono = () => estado.personagens.find(x => x.id === cid);
  const p0 = dono(), pac = p0 && pacoteDe(p0), inicio = pac && estadoNivel(pac, p0);
  if (!inicio?.pode) return;
  const classe0 = pac.nivel.classe ? p0.valores[pac.nivel.classe] : '';
  const chave = `${pac.id}|${inicio.atual}|${classe0}`;
  let r = rascunhos.get(cid);
  if (r?.chave !== chave) rascunhos.set(cid, r = { chave, i: 0, escolhas: {} });
  const E = r.escolhas;
  let rolando = false;
  const j = janela(`<div class="janela-topo"><h2>${esc(p0.nome)}: nível ${esc(inicio.proximo)}</h2><button data-fechar-janela aria-label="Fechar">✕</button></div>
    <div data-nv-corpo></div>`, { largura: 560 });
  j.el.classList.add('guia-nivel');
  const corpo = j.el.querySelector('[data-nv-corpo]');

  const passos = () => passosDoNivel(pac, dono(), E).filter(s => s.tipo !== 'numeros');
  const nomeCampo = (id) => pac.ficha.atributos.find(a => a.id === id)?.nome || id;
  const mostrar = (id, v) => { const a = pac.ficha.atributos.find(x => x.id === id); return a.tipo === 'lista' ? nomeOpcao((a.opcoes || []).find(o => String(valorOpcao(o)) === String(v)) ?? v) : v; };
  const itens = (l) => `<ul class="nv-itens">${l.map(x => `<li><b>${esc(x.nome)}</b>${x.texto ? `<span>${esc(x.texto)}</span>` : ''}</li>`).join('')}</ul>`;
  // opção de uma lista em que se escolhe uma só
  const opcao = (dados, ligada, nome, sub = '') => `<button class="nv-opcao ${ligada ? 'ligado' : ''}" aria-pressed="${!!ligada}" ${dados}><b>${esc(nome)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</button>`;
  const escrever = (rot, valor, extra = '') => `<label class="rot">${esc(rot)}<textarea rows="2" maxlength="600" data-nv-texto ${extra}>${esc(valor || '')}</textarea></label>`;

  const TELAS = {
    texto: () => '',
    caracteristicas: (s) => itens(s.itens),
    subclasse: (s, e) => {
      const modo = e.modo || (s.conhecida ? 'pronta' : '');
      return `<div class="nv-opcoes">${opcao('data-nv-modo="pronta"', modo === 'pronta', s.nome)}${opcao('data-nv-modo="outra"', modo === 'outra', 'Outra subclasse')}</div>
        ${modo === 'outra' ? escrever('Subclasse e o que ela ganha', e.texto) : itens(s.itens)}`;
    },
    somar: (s, e, p) => {
      const pts = e.pontos || {}, sobra = s.pontos - Object.values(pts).reduce((t, x) => t + x, 0);
      const alt = s.alternativa;
      const lista = `<div class="nv-pontos">${s.campos.map(c => {
        const n = pts[c] || 0, base = Number(p.valores[c]) || 0, meia = meiaMelhoria(s, p.valores, c);
        const ja = meia && String(p.valores[s.meia.campo] || '').split('\n').some(l => l.trim() === `${s.meia.texto}: ${nomeCampo(c)}`);
        const vira = meia && !ja ? base : Math.max(base, Math.min(s.limite, base + n * s.valor)), cheio = base + n * s.valor >= s.limite;
        return `<div class="${n ? 'ligado' : ''}"><span>${esc(nomeCampo(c))}</span>
          <output>${esc(mostrar(c, base))}${n ? ` → ${meia && !ja ? 'metade' : esc(mostrar(c, vira))}` : ''}</output>
          <button data-nv-ponto="${esc(c)}" data-v="-1" aria-label="Tirar de ${esc(nomeCampo(c))}" ${n ? '' : 'disabled'}>−</button>
          <button data-nv-ponto="${esc(c)}" data-v="1" aria-label="Pôr em ${esc(nomeCampo(c))}" ${sobra > 0 && n < s.por_campo && !cheio ? '' : 'disabled'}>+</button></div>`;
      }).join('')}</div>${s.opcional ? '' : `<p class="ajuda" role="status">${sobra ? `Falta escolher ${sobra}.` : 'Tudo escolhido.'}</p>`}`;
      if (!alt) return lista;
      return `<div class="nv-opcoes">${opcao('data-nv-alt=""', !e.alternativa, 'Aumentar atributo')}${opcao('data-nv-alt="1"', e.alternativa, alt.rotulo)}</div>
        ${e.alternativa ? escrever(alt.prefixo, e.texto) + (alt.texto ? `<p class="ajuda">${esc(alt.texto)}</p>` : '') : lista}`;
    },
    anotar: (s, e) => {
      const tem = e.itens || [], cabe = tem.length < (s.quantos || 50);
      const prontas = s.opcoes ? `<div class="nv-opcoes coluna">${s.opcoes.map(o => opcao(`data-nv-item="${esc(o.nome)}"`, tem.includes(o.nome), o.nome, o.texto)).join('')}</div>` : '';
      const outros = tem.filter(t => !(s.opcoes || []).some(o => o.nome === t));
      return `${prontas}${outros.length ? `<div class="chips">${outros.map(t => `<button class="chip ligado" data-nv-tirar="${esc(t)}" aria-label="Tirar ${esc(t)}">${esc(t)} ✕</button>`).join('')}</div>` : ''}
        ${cabe || s.quantos === 1 ? `<form class="nv-novo" data-nv-novo><input maxlength="300" ${s.nomes?.length ? 'list="nv-lista"' : ''} placeholder="${s.opcoes ? 'Ou escreva outro' : 'Escreva e toque em Adicionar'}" aria-label="${esc(s.titulo)}"><button>Adicionar</button></form>` : ''}
        ${s.nomes?.length ? `<datalist id="nv-lista">${s.nomes.map(n => `<option value="${esc(n)}">`).join('')}</datalist>` : ''}`;
    },
    linhas: (s, e) => s.itens.map((x, i) => `<label class="rot">${esc(x.rotulo)}<input maxlength="300" data-nv-linha="${i}" value="${esc(e.textos?.[i] || '')}"></label>`).join(''),
    vida: (s, e) => {
      const modo = e.modo || (s.dado ? 'media' : 'digitar'), v = calcularFicha(pac, { ...dono(), valores: montarNivel(pac, dono(), E).valores }); // já com o atributo escolhido neste nível
      const mod = s.soma ? Number(v[s.soma]) || 0 : 0;
      return `<div class="nv-opcoes">${s.dado ? opcao('data-nv-modo="media"', modo === 'media', `Valor fixo: ${s.dado / 2 + 1}`)
        + opcao('data-nv-rolar', modo === 'rolar', e.rolado ? `Rolado: ${e.rolado}` : `Rolar 1d${s.dado}`) : ''}${opcao('data-nv-modo="digitar"', modo === 'digitar', 'Digitar')}</div>
        ${modo === 'digitar' ? `<label class="rot">Quanto saiu no dado<input type="number" min="1" ${s.dado ? `max="${s.dado}"` : ''} data-nv-valor value="${esc(e.modo === 'digitar' ? e.valor : '')}"></label>` : ''}
        <p class="ajuda">${s.soma ? `Soma ${mod >= 0 ? '+' : ''}${esc(mod)} de Constituição.` : ''}${s.extras.map(x => ` ${esc(x.nome)}: +${esc(x.valor)}.`).join('')}${s.retroativo ? ' Se a Constituição aumentar neste nível, os níveis anteriores também ganham PV.' : ''}</p>`;
    },
    classe: (s, e) => {
      const b = escolhaDoBeneficio(pac, s, e);
      return `${b ? `<p>Benefício de ${esc(e.nome)}:</p><div class="nv-opcoes">${b.opcoes.map((o, i) => opcao(`data-nv-beneficio="${i}"`, e.beneficio === i, o.nome)).join('')}</div>` : ''}
        <div class="nv-opcoes coluna">${s.opcoes.atuais.map(c => opcao(`data-nv-classe="${esc(c.nome)}"`, e.nome === c.nome, c.nome, `Nível ${c.nivel} → ${c.nivel + 1}`)).join('')}</div>
        ${s.opcoes.novas.length ? `<details ${s.opcoes.atuais.length && !s.opcoes.novas.some(c => c.nome === e.nome) ? '' : 'open'}><summary>Começar uma classe nova</summary><div class="nv-opcoes coluna">${s.opcoes.novas.map(c => opcao(`data-nv-classe="${esc(c.nome)}"`, e.nome === c.nome, c.nome, c.texto)).join('')}</div></details>`
          : s.opcoes.cheio ? '<p class="ajuda">Para começar outra classe, leve antes uma das atuais ao nível máximo.</p>' : ''}`;
    },
    poder: (s, e) => `${s.opcoes.length ? `<div class="nv-opcoes coluna">${s.opcoes.map(o => opcao(`data-nv-nome="${esc(o.nome)}"`, e.nome === o.nome, `${o.nome} · ${pac.nivel.multiclasse.poderes.grau} ${o.grau ? `${o.grau} → ${o.grau + 1}` : 1}`, o.texto)).join('')}</div>` : ''}
      ${escrever('Ou escreva outro poder', e.nome ? '' : e.texto, 'data-nv-livre')}`,
    dominio: (s, e) => `<div class="nv-opcoes coluna">${s.opcoes.map(o => opcao(`data-nv-nome="${esc(o.nome)}"`, e.nome === o.nome, o.nome, `Requisitos: ${o.requisito || 'nenhum'}\n${o.texto || ''}`)).join('')}</div>
      ${escrever('Ou escreva outro poder', e.nome ? '' : e.texto, 'data-nv-livre')}`,
  };

  const telaConferir = () => {
    const m = montarNivel(pac, dono(), E), X = pac.nivel.experiencia, xp = X ? Number(dono().valores[X.campo]) || 0 : 0;
    return `<h3>Confira o que vai mudar</h3>
      ${m.pendencias.length ? `<div class="nv-falta"><b>Ficou sem escolher</b><ul>${m.pendencias.map(x => `<li>${esc(x.titulo)}: ${esc(x.falta)} <button data-nv-ir="${esc(x.id)}">Voltar lá</button></li>`).join('')}</ul></div>` : ''}
      ${X && xp < X.custo ? `<p class="nv-falta">Subir de nível custa ${esc(X.custo)} de ${esc(nomeCampo(X.campo))}, e a ficha tem ${esc(xp)}. Se o mestre liberou, pode aplicar: nada será descontado.</p>` : ''}
      <dl class="nv-resumo">${m.resumo.map(x => `<dt>${esc(x.nome)}</dt><dd>${x.mais ? [...x.menos.map(l => `<del>${esc(l)}</del>`), ...x.mais.map(l => `<ins>${esc(l)}</ins>`)].join('') : `${esc(x.de)} → <b>${esc(x.para)}</b>`}</dd>`).join('')}</dl>
      <p class="ajuda">Nada mudou ainda. Depois de aplicar, você pode desfazer no topo da ficha.</p>`;
  };

  function render(topo = true) {
    const p = dono();
    // a ficha mudou por fora (outro aparelho, o mestre): o que foi escolhido não vale mais
    if (!p || estadoNivel(pac, p).atual !== inicio.atual || (pac.nivel.classe && p.valores[pac.nivel.classe] !== classe0)) { j.fechar(); if (p) avisar('A ficha mudou. Abra o guia de novo.'); return; }
    const l = passos(), fim = l.length;
    r.i = Math.max(0, Math.min(r.i, fim));
    const s = l[r.i], y = j.el.scrollTop, aberto = corpo.querySelector('details')?.open;
    corpo.innerHTML = `<div class="nv-progresso" aria-label="Passo ${r.i + 1} de ${fim + 1}">${Array.from({ length: fim + 1 }, (_, i) => `<i class="${i <= r.i ? 'ligado' : ''}"></i>`).join('')}</div>
      ${s ? `<h3>${esc(s.titulo)}${s.classe && s.tipo !== 'classe' ? `: ${esc(s.classe)}` : ''}</h3>${s.texto ? `<p>${esc(s.texto)}</p>` : ''}${TELAS[s.tipo](s, E[s.id] || {}, p)}` : telaConferir()}
      <div class="linha-acoes nv-acoes">${r.i ? '<button data-nv-voltar>Voltar</button>' : ''}
        <button class="primario" ${s ? 'data-nv-proximo' : 'data-nv-aplicar'}>${s ? (r.i === fim - 1 ? 'Conferir' : 'Próximo') : `Aplicar nível ${esc(inicio.proximo)}`}</button></div>
      ${!s && pac.nivel.fonte ? `<p class="ajuda">${esc(pac.nivel.fonte)}</p>` : ''}`;
    if (aberto && corpo.querySelector('details')) corpo.querySelector('details').open = true;
    j.el.scrollTop = topo ? 0 : y;
  }
  const atual = () => { const s = passos()[r.i]; return s && [s, E[s.id] ??= {}]; };
  function adicionar() {
    const c = corpo.querySelector('[data-nv-novo] input'), t = c?.value.trim();
    if (!t) return false;
    const [s, e] = atual();
    e.itens = s.quantos === 1 ? [t] : [...new Set([...(e.itens || []), t])];
    c.value = '';
    return true;
  }

  corpo.addEventListener('input', (ev) => {
    const d = ev.target.dataset, a = atual();
    if (!a) return;
    const [, e] = a;
    if ('nvTexto' in d) {
      e.texto = ev.target.value;
      if ('nvLivre' in d && e.texto.trim() && e.nome) { e.nome = ''; corpo.querySelectorAll('.nv-opcao.ligado').forEach(b => { b.classList.remove('ligado'); b.setAttribute('aria-pressed', 'false'); }); }
    }
    if (d.nvLinha) (e.textos ??= {})[d.nvLinha] = ev.target.value;
    if ('nvValor' in d) { const max = Number(ev.target.max) || Infinity; e.modo = 'digitar'; e.valor = Math.max(0, Math.min(max, Math.floor(Number(ev.target.value)) || 0)); }
  });
  corpo.addEventListener('submit', (ev) => { ev.preventDefault(); if (adicionar()) { render(false); corpo.querySelector('[data-nv-novo] input')?.focus(); } });
  corpo.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b || rolando) return;
    const d = b.dataset;
    if (!dono()) { j.fechar(); return; }
    if ('nvProximo' in d) { adicionar(); r.i++; render(); return; }
    if ('nvVoltar' in d) { if (atual()) adicionar(); r.i--; render(); return; }
    if (d.nvIr) { r.i = passos().findIndex(s => s.id === d.nvIr); render(); return; }
    if ('nvAplicar' in d) {
      const p = dono();
      if (estadoNivel(pac, p).atual !== inicio.atual) { render(); return; }
      aplicarNivel(p, montarNivel(pac, p, E));
      rascunhos.delete(cid); j.fechar(); mudou('personagens');
      avisar(`${p.nome} subiu para o nível ${inicio.proximo}`);
      return;
    }
    const a = atual();
    if (!a) return;
    const [s, e] = a;
    if (d.nvModo) { e.modo = d.nvModo; if (d.nvModo === 'digitar') e.valor = 0; }
    else if ('nvRolar' in d) {
      // o dado rola uma vez só, no chat, para a mesa ver; tocar de novo volta ao mesmo resultado
      if (!e.rolado) {
        rolando = true;
        try { e.rolado = (await rolarNoChat(`1d${s.dado}`, `${s.titulo}: nível ${inicio.proximo}`, dono()))?.total; } finally { rolando = false; }
        if (!e.rolado) return;
      }
      e.modo = 'rolar'; e.valor = e.rolado;
    }
    else if ('nvAlt' in d) e.alternativa = !!d.nvAlt;
    else if (d.nvPonto) { e.pontos = { ...e.pontos, [d.nvPonto]: Math.max(0, (e.pontos?.[d.nvPonto] || 0) + Number(d.v)) }; }
    else if (d.nvItem) { const tem = e.itens || []; e.itens = tem.includes(d.nvItem) ? tem.filter(x => x !== d.nvItem) : s.quantos === 1 ? [d.nvItem] : [...tem, d.nvItem]; }
    else if (d.nvTirar) e.itens = e.itens.filter(x => x !== d.nvTirar);
    else if (d.nvClasse) {
      if (e.nome !== d.nvClasse) for (const x of passos()) if (['poder', 'dominio'].includes(x.tipo)) delete E[x.id];
      if (e.nome !== d.nvClasse) delete e.beneficio;
      e.nome = d.nvClasse;
      render(!!escolhaDoBeneficio(pac, s, e)); return;
    }
    else if (d.nvBeneficio) e.beneficio = Number(d.nvBeneficio);
    else if (d.nvNome) { e.nome = d.nvNome; e.texto = ''; }
    else return;
    render(false);
  });
  render();
}
