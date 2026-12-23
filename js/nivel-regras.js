// Lumen: contas da subida de nível (sem tela, testável no PC).
// O que muda em cada nível vem da chave "nivel" do pacote; sistema sem ela não tem guia. O formato está no README.
import { avaliar } from './dice.js';
import { calcularFicha, nomeOpcao, valorOpcao } from './pack.js';

const MAX_DESFAZER = 5; // cada registro guarda os textos que mudaram
const num = (x) => Number(x) || 0;
const linhasDe = (t) => String(t ?? '').split('\n').filter(l => l.trim());
const mesmo = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const atributo = (pac, id) => pac.ficha.atributos.find(a => a.id === id);
const sinal = (n) => (n >= 0 ? '+' : '') + n;

export function estadoNivel(pac, p) {
  const G = pac?.nivel, a = G && atributo(pac, G.campo);
  if (!a) return null;
  const atual = num(p.valores?.[G.campo]), maximo = G.maximo ?? a.max ?? Infinity;
  const ultimo = historico(p).at(-1);
  return { atual, proximo: atual + 1, maximo, pode: atual < maximo, desfazer: ultimo?.para === atual ? ultimo : null };
}
// a ficha pode ter vindo de outra pessoa: só passa o que tem o formato certo
const historico = (p) => (Array.isArray(p?.niveis) ? p.niveis : []).filter(r => r && typeof r === 'object' && Number.isFinite(r.de) && Number.isFinite(r.para));

// linha da tabela que vale no nível n: { "1": x, "5": y } quer dizer x até o 4 e y do 5 em diante
export function valorNoNivel(tabela, n) {
  let v;
  for (const k of Object.keys(tabela || {}).map(Number).sort((a, b) => a - b)) if (k <= n) v = tabela[k];
  return v;
}
const classeDe = (pac, p) => { const G = pac.nivel; return G.classe && Object.hasOwn(G.classes || {}, p.valores[G.classe]) ? G.classes[p.valores[G.classe]] : null; };
const cumpre = (so, p) => Object.entries(so || {}).every(([campo, vals]) => vals.some(v => mesmo(v, p.valores[campo])));
const numerosDe = (tab, n) => Object.entries(tab || {}).map(([nome, t]) => [nome, valorNoNivel(t, n)]).filter(([, v]) => v !== undefined);

// ---------- passos ----------
// Os passos que valem para este personagem no próximo nível, já com os textos e opções resolvidos.
// "escolhas" é { id do passo: escolha }: alguns passos dependem do que foi escolhido antes.
export function passosDoNivel(pac, p, escolhas = {}) {
  const G = pac.nivel, { proximo: n } = estadoNivel(pac, p), classe = classeDe(pac, p), nomeClasse = G.classe ? p.valores[G.classe] : '';
  const vale = (x) => { const l = x.niveis_por?.[nomeClasse] || x.niveis; return (!l || l.includes(n)) && cumpre(x.so, p); };
  const saida = [];
  (G.passos || []).forEach((s, i) => {
    if (!vale(s)) return;
    const passo = { ...s, id: String(i) };
    if (s.tipo === 'caracteristicas') {
      passo.itens = classe?.niveis?.[n] || [];
      if (!passo.itens.length) return;
    } else if (s.tipo === 'subclasse') {
      const sub = classe?.subclasse;
      if (!sub?.niveis?.[n]) return;
      Object.assign(passo, { nome: sub.nome, itens: sub.niveis[n], conhecida: linhasDe(p.valores[s.campo]).some(l => l.includes(sub.nome)) });
    } else if (s.tipo === 'somar') {
      passo.limite = s.limite === undefined ? Infinity : typeof s.limite === 'string' ? avaliar(s.limite, { nivel: n }).total : s.limite;
      passo.valor = s.valor || 1; passo.por_campo = s.por_campo || s.pontos;
    } else if (s.tipo === 'vida') {
      const extras = (s.extras || []).filter(x => cumpre(x.so, p)).map(x => ({ nome: x.nome, valor: x.valor }));
      const v = classe?.subclasse?.vida;
      if (v && n >= v.nivel && temSubclasse(pac, p, escolhas, n)) extras.push({ nome: classe.subclasse.nome, valor: n === v.nivel ? v.valor : v.depois });
      Object.assign(passo, { dado: s.dado || classe?.dado, extras });
    } else if (s.tipo === 'linhas') {
      passo.itens = (s.itens || []).filter(vale);
      if (!passo.itens.length) return;
    } else if (s.tipo === 'anotar' && s.sugestoes) {
      const g = s.sugestoes;
      passo.nomes = (pac.compendio?.[g.secao] || []).filter(x => Object.entries(g.igual || {}).every(([k, campo]) =>
        String(x[k] ?? '').split(',').some(y => mesmo(y, p.valores[campo])))).map(x => x.nome);
    } else if (s.tipo === 'numeros') {
      const antes = Object.fromEntries(numerosDe(classe?.[s.tabela], n - 1));
      passo.itens = numerosDe(classe?.[s.tabela], n).map(([nome, para]) => ({ nome, de: antes[nome], para }));
      if (!passo.itens.length) return;
    } else if (s.tipo === 'classe') {
      passo.opcoes = opcoesDeClasse(pac, p);
    } else if (s.tipo === 'poder') {
      const c = classeEscolhida(pac, p, escolhas);
      if (!c) return;
      Object.assign(passo, { classe: c.nome, opcoes: poderesDaClasse(pac, p, c.nome) });
    } else if (s.tipo === 'dominio') {
      const c = classeEscolhida(pac, p, escolhas);
      if (!c || c.nivel + 1 !== G.multiclasse.maximo) return;
      const tem = linhasDe(p.valores[G.multiclasse.dominio.campo]);
      const pede = (o) => /^nenhum/i.test(o.requisito || '') ? 1 : String(o.requisito || '').toLowerCase().includes(c.nome.toLowerCase()) ? 0 : 2;
      Object.assign(passo, { classe: c.nome, opcoes: (pac.compendio?.[G.multiclasse.dominio.secao] || []).filter(o => !tem.some(l => mesmo(l, o.nome)))
        .map(o => ({ ...o, ordem: pede(o) })).sort((a, b) => a.ordem - b.ordem) });
    }
    saida.push(passo);
  });
  return saida;
}

function temSubclasse(pac, p, escolhas, n) {
  const sub = classeDe(pac, p).subclasse;
  const i = pac.nivel.passos.findIndex(s => s.tipo === 'subclasse');
  if (i < 0) return false;
  const e = escolhas[i], conhecida = linhasDe(p.valores[pac.nivel.passos[i].campo]).some(l => l.includes(sub.nome));
  return sub.niveis[n] && e?.modo ? e.modo === 'pronta' : conhecida;
}

// ---------- classes com nível próprio (Fabula Ultima) ----------
export function opcoesDeClasse(pac, p) {
  const M = pac.nivel.multiclasse;
  const vagas = M.vagas.map((v, i) => ({ i, ...v, nome: String(p.valores[v.classe] ?? '').trim(), nivel: num(p.valores[v.nivel]) }));
  const tem = vagas.filter(v => v.nome || v.nivel > 0), livre = vagas.find(v => !v.nome && !v.nivel);
  const abertas = tem.filter(v => v.nivel < M.maximo);
  const novas = livre && abertas.length < M.abertas ? (pac.compendio?.[M.secao] || []).filter(c => !tem.some(v => mesmo(v.nome, c.nome))) : [];
  return {
    atuais: abertas.map(v => ({ vaga: v.i, nome: v.nome || `Classe ${v.i + 1}`, nivel: v.nivel })),
    novas: novas.map(c => ({ vaga: livre.i, nome: c.nome, nivel: 0, texto: String(c.beneficio || '').trim() })),
    cheio: abertas.length >= M.abertas,
  };
}
function classeEscolhida(pac, p, escolhas) {
  const i = pac.nivel.passos.findIndex(s => s.tipo === 'classe'), e = escolhas[i];
  if (!e?.nome) return null;
  const o = opcoesDeClasse(pac, p);
  return [...o.atuais, ...o.novas].find(x => mesmo(x.nome, e.nome)) || null;
}
const grauDe = (linha, palavra) => num(linha.match(new RegExp(`\\b${palavra}\\s*(\\d+)`))?.[1]) || 1;
export function poderesDaClasse(pac, p, classe) {
  const W = pac.nivel.multiclasse.poderes, tem = linhasDe(p.valores[W.campo]);
  return (pac.compendio?.[W.secao] || []).filter(x => mesmo(x.classe, classe)).map(x => {
    const linha = tem.find(l => l.trim().toLowerCase().startsWith(x.nome.toLowerCase()));
    return { ...x, grau: linha ? grauDe(linha, W.grau) : 0, linha };
  }).filter(x => x.grau < (num(x[W.max]) || 1));
}
// a classe nova dá um benefício que o pacote deixa a pessoa escolher
export function escolhaDoBeneficio(pac, passo, e) {
  const nova = e?.nome && passo.opcoes.novas.some(c => mesmo(c.nome, e.nome));
  return nova ? (pac.nivel.multiclasse.escolhas || []).find(x => x.classes.some(c => mesmo(c, e.nome))) || null : null;
}

// ---------- o que falta em cada passo ----------
const usados = (e) => Object.values(e?.pontos || {}).reduce((s, x) => s + num(x), 0);
export function pendencia(pac, passo, e = {}) {
  switch (passo.tipo) {
    case 'subclasse': return e.modo === 'outra' ? (e.texto?.trim() ? '' : 'escreva o que a sua subclasse ganha') : e.modo || passo.conhecida ? '' : 'escolha a subclasse';
    case 'somar': {
      if (passo.opcional) return '';
      if (e.alternativa) return e.texto?.trim() ? '' : 'escreva o talento escolhido';
      const falta = passo.pontos - usados(e);
      return falta > 0 ? `falta${falta > 1 ? 'm' : ''} ${falta} ${falta > 1 ? 'escolhas' : 'escolha'}` : '';
    }
    case 'anotar': return passo.opcional || e.itens?.length ? '' : 'escolha ou escreva';
    case 'linhas': { const f = passo.itens.filter((x, i) => !e.textos?.[i]?.trim()).length; return f ? `falta${f > 1 ? 'm' : ''} ${f}` : ''; }
    case 'vida': return e.modo && e.modo !== 'media' && !num(e.valor) ? 'role o dado ou digite o valor' : passo.dado || num(e.valor) ? '' : 'digite o valor';
    case 'classe': return !e.nome ? 'escolha a classe' : escolhaDoBeneficio(pac, passo, e) && e.beneficio === undefined ? 'escolha o benefício' : '';
    case 'poder': case 'dominio': return e.nome || e.texto?.trim() ? '' : 'escolha o poder';
    default: return '';
  }
}

// ---------- aplicar ----------
// { campo: valor } troca, { '+campo': n } soma, { '<<campo': texto } acrescenta uma linha
export function aplicarMudancas(valores, mudancas, limites = {}) {
  for (const [k, v] of Object.entries(mudancas || {})) {
    if (k.startsWith('+')) {
      const c = k.slice(1), antes = num(valores[c]);
      valores[c] = limites[c] === undefined ? antes + Number(v) : Math.max(antes, Math.min(limites[c], antes + Number(v)));
    } else if (k.startsWith('<<')) {
      const c = k.slice(2), atual = String(valores[c] || '').trim();
      if (!atual.split('\n').includes(v)) valores[c] = atual ? atual + '\n' + v : v;
    } else valores[k] = v;
  }
}
const somarLinha = (valores, campo, texto) => aplicarMudancas(valores, { ['<<' + campo]: texto });
function trocarLinha(valores, campo, acha, nova) {
  const l = String(valores[campo] || '').split('\n'), i = l.findIndex(acha);
  if (i < 0) { if (nova) somarLinha(valores, campo, nova); return; }
  l.splice(i, 1, ...(nova ? [nova] : [])); valores[campo] = l.join('\n');
}
// quem já tem o atributo alto anota meia melhoria, e a segunda metade aumenta o atributo
export const meiaMelhoria = (passo, valores, campo) => !!passo.meia && num(valores[campo]) >= passo.meia.a_partir;

// Monta a ficha do próximo nível sem mexer na atual. Devolve { valores, recursos, resumo, pendencias, registro }.
export function montarNivel(pac, p, escolhas = {}) {
  const G = pac.nivel, { atual, proximo: n } = estadoNivel(pac, p), passos = passosDoNivel(pac, p, escolhas);
  const novo = { ...p, valores: { ...p.valores }, recursos: { ...p.recursos } }, V = novo.valores;
  const nomeClasse = G.classe ? p.valores[G.classe] : '', pendencias = [];
  const nomeCampo = (id) => (atributo(pac, id) || pac.ficha.campos?.find(c => c.id === id))?.nome || id;
  let vida = null;
  for (const s of passos) {
    const e = escolhas[s.id] || {}, falta = pendencia(pac, s, e);
    if (falta) pendencias.push({ id: s.id, titulo: s.titulo, falta });
    const etiqueta = `Nível ${n}${nomeClasse ? ` (${nomeClasse})` : ''}`;
    if (s.tipo === 'caracteristicas') {
      somarLinha(V, s.campo, `${etiqueta}: ${s.itens.map(x => x.nome).join(', ')}`);
      for (const x of s.itens) aplicarMudancas(V, x.mudancas, x.limites);
    } else if (s.tipo === 'subclasse') {
      const pronta = e.modo ? e.modo === 'pronta' : s.conhecida;
      if (pronta) { somarLinha(V, s.campo, `Nível ${n} (${s.nome}): ${s.itens.map(x => x.nome).join(', ')}`); for (const x of s.itens) aplicarMudancas(V, x.mudancas, x.limites); }
      else if (e.modo === 'outra' && e.texto?.trim()) somarLinha(V, s.campo, `Nível ${n} (subclasse): ${umaLinha(e.texto)}`);
    } else if (s.tipo === 'texto') {
      if (s.campo && s.linha) somarLinha(V, s.campo, `Nível ${n}: ${s.linha}`);
    } else if (s.tipo === 'somar') {
      if (e.alternativa && s.alternativa) { if (e.texto?.trim()) somarLinha(V, s.alternativa.campo, `${s.alternativa.prefixo} (nível ${n}): ${umaLinha(e.texto)}`); continue; }
      let sobra = s.pontos;
      for (const c of s.campos) {
        for (let k = Math.min(num(e.pontos?.[c]), s.por_campo, sobra); k > 0; k--, sobra--) {
          if (meiaMelhoria(s, V, c)) {
            const linha = `${s.meia.texto}: ${nomeCampo(c)}`;
            if (!linhasDe(V[s.meia.campo]).some(l => mesmo(l, linha))) { somarLinha(V, s.meia.campo, linha); continue; }
            trocarLinha(V, s.meia.campo, l => mesmo(l, linha), '');
          }
          if (num(V[c]) < s.limite) V[c] = Math.min(s.limite, num(V[c]) + s.valor);
        }
      }
    } else if (s.tipo === 'anotar') {
      const itens = (e.itens || []).slice(0, s.quantos || 50).map(umaLinha).filter(Boolean);
      for (const t of itens) somarLinha(V, s.campo, s.prefixo ? `${s.prefixo} (nível ${n}): ${t}` : t);
    } else if (s.tipo === 'linhas') {
      s.itens.forEach((x, i) => { const t = umaLinha(e.textos?.[i]); if (t) somarLinha(V, s.campo, `${x.rotulo} (nível ${n}): ${t}`); });
    } else if (s.tipo === 'numeros') {
      trocarLinha(V, s.campo, l => l.startsWith(s.prefixo + ':'), `${s.prefixo}: ${s.itens.map(x => `${x.nome} ${x.para}`).join(' · ')}`);
    } else if (s.tipo === 'vida') vida = [s, e];
    else if (s.tipo === 'classe') {
      const c = classeEscolhida(pac, p, escolhas), M = G.multiclasse;
      if (!c) continue;
      const vaga = M.vagas[c.vaga], ficha = c.nivel ? null : (pac.compendio?.[M.secao] || []).find(x => mesmo(x.nome, c.nome));
      if (ficha?.aplicar?.[vaga.op]) aplicarMudancas(V, ficha.aplicar[vaga.op]); else aplicarMudancas(V, { ['+' + vaga.nivel]: 1 });
      aplicarMudancas(V, escolhaDoBeneficio(pac, s, e)?.opcoes[e.beneficio]?.mudancas);
    } else if (s.tipo === 'poder') {
      const W = G.multiclasse.poderes, x = s.opcoes.find(o => mesmo(o.nome, e.nome));
      if (x?.linha) trocarLinha(V, W.campo, l => l === x.linha, new RegExp(`\\b${W.grau}\\s*\\d+`).test(x.linha) ? x.linha.replace(new RegExp(`\\b${W.grau}\\s*\\d+`), `${W.grau} ${x.grau + 1}`) : `${x.linha} ${W.grau} ${x.grau + 1}`);
      else if (x) somarLinha(V, W.campo, `${x.nome} (${s.classe}) ${W.grau} 1`);
      else if (e.texto?.trim()) somarLinha(V, W.campo, umaLinha(e.texto));
    } else if (s.tipo === 'dominio') {
      const t = s.opcoes.some(o => o.nome === e.nome) ? e.nome : umaLinha(e.texto);
      if (t) somarLinha(V, G.multiclasse.dominio.campo, t);
    }
  }
  V[G.campo] = n;
  const X = G.experiencia;
  if (X && num(V[X.campo]) >= X.custo) V[X.campo] = num(V[X.campo]) - X.custo;

  const antes = calcularFicha(pac, p);
  if (vida) {
    const [s, e] = vida, dado = e.modo && e.modo !== 'media' ? num(e.valor) : s.dado ? s.dado / 2 + 1 : num(e.valor);
    if (dado > 0) {
      const mod = s.soma ? num(calcularFicha(pac, novo)[s.soma]) : 0, modAntes = s.soma ? num(antes[s.soma]) : 0;
      const ganho = Math.max(s.minimo ?? 0, dado + mod) + s.extras.reduce((t, x) => t + x.valor, 0);
      V[s.campo] = num(V[s.campo]) + ganho + (s.retroativo ? (mod - modAntes) * atual : 0);
    }
  }
  // quem sobe de nível fica com o que o recurso cresceu; os que começam em outro valor (vida temporária) não mudam
  const depois = calcularFicha(pac, novo);
  for (const c of pac.ficha.campos || []) {
    if (c.tipo !== 'recurso' || c.inicial !== undefined) continue;
    const mais = num(depois[c.id + '_max']) - num(antes[c.id + '_max']);
    if (mais > 0) novo.recursos[c.id] = num(p.recursos[c.id]) + mais;
  }

  const registro = { de: atual, para: n, valores: {}, recursos: {} };
  for (const k of Object.keys(V)) if (V[k] !== p.valores[k]) registro.valores[k] = { a: p.valores[k] ?? '', d: V[k] };
  for (const k of Object.keys(novo.recursos)) if (novo.recursos[k] !== p.recursos[k]) registro.recursos[k] = { a: num(p.recursos[k]), d: novo.recursos[k] };
  return { valores: V, recursos: novo.recursos, resumo: resumir(pac, p, novo, antes, calcularFicha(pac, novo)), pendencias, registro };
}
const umaLinha = (t) => String(t ?? '').trim().replace(/\s*\n\s*/g, '; ').slice(0, 600);

// O que mudou, para a pessoa conferir: [{ nome, de, para }] e, nos textos, [{ nome, mais: [linhas], menos: [linhas] }]
function resumir(pac, p, novo, antes, depois) {
  const lista = [], fmt = (n) => (typeof n === 'number' && !Number.isInteger(n) ? n.toFixed(1).replace('.', ',') : n);
  const valor = (a, v) => {
    if (a.tipo === 'caixa') return v ? 'sim' : 'não';
    if (a.tipo === 'lista') return nomeOpcao((a.opcoes || []).find(o => String(valorOpcao(o)) === String(v)) ?? String(v));
    return v === '' || v === undefined ? 'vazio' : fmt(v);
  };
  for (const a of pac.ficha.atributos) {
    const x = p.valores[a.id], y = novo.valores[a.id];
    if (x === y) continue;
    if (a.tipo === 'area') {
      const l1 = linhasDe(x), l2 = linhasDe(y);
      lista.push({ nome: a.nome, mais: l2.filter(l => !l1.includes(l)), menos: l1.filter(l => !l2.includes(l)) });
    } else lista.push({ nome: a.nome, de: valor(a, x), para: valor(a, y) });
  }
  for (const c of pac.ficha.campos || []) {
    if (c.oculto) continue;
    if (c.tipo === 'recurso') {
      const m1 = num(antes[c.id + '_max']), m2 = num(depois[c.id + '_max']), a1 = num(p.recursos[c.id]), a2 = num(novo.recursos[c.id]);
      if (a1 !== a2) lista.push({ nome: c.nome, de: `${fmt(a1)} de ${fmt(m1)}`, para: `${fmt(a2)} de ${fmt(m2)}` });
    } else if (antes[c.id] !== depois[c.id]) {
      const mod = c.id.startsWith('mod_') || /b[oô]nus/i.test(c.nome);
      lista.push({ nome: c.nome, de: mod ? sinal(fmt(antes[c.id])) : fmt(antes[c.id]), para: mod ? sinal(fmt(depois[c.id])) : fmt(depois[c.id]) });
    }
  }
  return lista;
}

export function aplicarNivel(p, m) {
  Object.assign(p, { valores: m.valores, recursos: m.recursos, niveis: [...historico(p), m.registro].slice(-MAX_DESFAZER) });
}

// Volta o último nível. O que a pessoa mudou na ficha depois de subir continua lá.
export function desfazerNivel(pac, p) {
  const r = estadoNivel(pac, p)?.desfazer;
  if (!r) return false;
  const V = { ...p.valores };
  for (const a of pac.ficha.atributos) {
    const x = r.valores?.[a.id];
    if (!x || typeof x !== 'object') continue;
    if (V[a.id] === x.d) V[a.id] = x.a;
    else if (a.tipo === 'numero') V[a.id] = num(V[a.id]) - (num(x.d) - num(x.a));
    else if (a.tipo === 'area') {
      const l1 = linhasDe(x.a), l2 = linhasDe(x.d), linhas = String(V[a.id] || '').split('\n');
      const some = l2.filter(l => !l1.includes(l)), volta = l1.filter(l => !l2.includes(l) && !linhas.includes(l));
      let onde = linhas.length;
      for (const l of some) { const i = linhas.lastIndexOf(l); if (i >= 0) { linhas.splice(i, 1); onde = Math.min(onde, i); } }
      linhas.splice(onde, 0, ...volta);
      V[a.id] = linhas.join('\n');
    }
  }
  const recursos = { ...p.recursos }, max = calcularFicha(pac, { ...p, valores: V });
  for (const c of pac.ficha.campos || []) {
    const x = c.tipo === 'recurso' && r.recursos?.[c.id];
    if (!x || typeof x !== 'object') continue;
    const agora = num(recursos[c.id]);
    // quem se feriu depois de subir não cai a zero só por desfazer
    recursos[c.id] = agora === x.d ? num(x.a) : Math.min(num(max[c.id + '_max']), Math.max(Math.min(1, agora), agora - (num(x.d) - num(x.a))));
  }
  Object.assign(p, { valores: V, recursos, niveis: historico(p).slice(0, -1) });
  return true;
}

// ---------- conferir a chave "nivel" de um pacote ----------
const TIPOS = ['caracteristicas', 'subclasse', 'texto', 'somar', 'anotar', 'linhas', 'numeros', 'vida', 'classe', 'poder', 'dominio'];
const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
export function errosDoNivel(G, atributos, campos) {
  const erros = [], err = (m) => erros.push('nivel: ' + m);
  if (!obj(G)) return ['"nivel" precisa ser um objeto'];
  const tipoDe = (id) => atributos.find(a => a.id === id)?.tipo;
  const existe = (id, onde, tipos) => {
    if (!atributos.some(a => a.id === id)) err(`${onde}: "${id}" não é um atributo da ficha`);
    else if (tipos && !tipos.includes(tipoDe(id) || 'numero')) err(`${onde}: "${id}" precisa ser do tipo ${tipos.join(' ou ')}`);
  };
  const TEXTO = ['area', 'texto'], NUMERO = ['numero', 'lista'];
  const numero = (v, onde) => { if (v !== undefined && !Number.isFinite(v)) err(`${onde} precisa ser um número`); };
  const mudancas = (m, onde) => { if (m === undefined) return; if (!obj(m)) err(`${onde}: "mudancas" precisa ser um objeto`); else for (const [k, v] of Object.entries(m)) { existe(k.replace(/^(<<|\+)/, ''), onde); if (k.startsWith('+')) numero(v, `${onde}: "${k}"`); } };
  const condicao = (so, onde) => { if (so === undefined) return; if (!obj(so)) err(`${onde}: "so" precisa ser um objeto`); else for (const [k, v] of Object.entries(so)) { existe(k, onde); if (!Array.isArray(v)) err(`${onde}: "so.${k}" precisa ser uma lista`); } };
  const niveis = (l, onde) => { if (l !== undefined && (!Array.isArray(l) || !l.every(Number.isInteger))) err(`${onde}: "niveis" precisa ser uma lista de números`); };
  const ganhos = (t, onde) => {
    if (t === undefined) return;
    if (!obj(t)) { err(`${onde}: "niveis" precisa ser um objeto`); return; }
    for (const [n, l] of Object.entries(t)) {
      if (!/^\d+$/.test(n) || !Array.isArray(l) || !l.every(x => obj(x) && typeof x.nome === 'string')) { err(`${onde}, nível ${n}: precisa ser uma lista com "nome"`); continue; }
      for (const x of l) { mudancas(x.mudancas, `${onde}, ${x.nome}`); if (x.limites !== undefined && !obj(x.limites)) err(`${onde}, ${x.nome}: "limites" precisa ser um objeto`); }
    }
  };
  existe(G.campo, '"campo"', ['numero']);
  numero(G.maximo, '"maximo"');
  if (G.classe !== undefined) existe(G.classe, '"classe"');
  if (G.classes !== undefined && !obj(G.classes)) err('"classes" precisa ser um objeto');
  else for (const [nome, c] of Object.entries(G.classes || {})) {
    if (!obj(c)) { err(`classe ${nome}: precisa ser um objeto`); continue; }
    numero(c.dado, `classe ${nome}: "dado"`);
    ganhos(c.niveis, `classe ${nome}`);
    for (const k of ['tabela', 'magia']) if (c[k] !== undefined && (!obj(c[k]) || !Object.values(c[k]).every(obj))) err(`classe ${nome}: "${k}" precisa ter uma linha por nome`);
    if (c.subclasse !== undefined) {
      if (!obj(c.subclasse) || typeof c.subclasse.nome !== 'string' || !obj(c.subclasse.niveis)) err(`classe ${nome}: "subclasse" precisa de "nome" e "niveis"`);
      else { ganhos(c.subclasse.niveis, `subclasse ${c.subclasse.nome}`); if (c.subclasse.vida !== undefined && !(obj(c.subclasse.vida) && ['nivel', 'valor', 'depois'].every(k => Number.isFinite(c.subclasse.vida[k])))) err(`subclasse ${c.subclasse.nome}: "vida" precisa de nivel, valor e depois`); }
    }
  }
  if (G.experiencia !== undefined) { if (!obj(G.experiencia)) err('"experiencia" precisa ser um objeto'); else { existe(G.experiencia.campo, '"experiencia"', ['numero']); if (!Number.isFinite(G.experiencia.custo)) err('"experiencia" precisa de "custo"'); } }
  const M = G.multiclasse;
  let multi = false;
  if (M !== undefined) {
    multi = obj(M) && Array.isArray(M.vagas) && M.vagas.every(obj) && Number.isFinite(M.maximo) && Number.isFinite(M.abertas) && typeof M.secao === 'string' && obj(M.poderes) && obj(M.dominio);
    if (!multi) err('"multiclasse" precisa de vagas, maximo, abertas, secao, poderes e dominio');
    else {
      for (const v of M.vagas) { existe(v.classe, '"multiclasse"', ['texto']); existe(v.nivel, '"multiclasse"', ['numero']); }
      existe(M.poderes.campo, '"multiclasse.poderes"', TEXTO); existe(M.dominio.campo, '"multiclasse.dominio"', TEXTO);
      if (!/^\p{L}+$/u.test(M.poderes.grau || '')) err('"multiclasse.poderes" precisa de "grau" (só letras)');
      if (M.escolhas !== undefined && !(Array.isArray(M.escolhas) && M.escolhas.every(x => obj(x) && Array.isArray(x.classes) && Array.isArray(x.opcoes) && x.opcoes.every(obj)))) err('"multiclasse.escolhas" precisa ser uma lista de classes e opcoes');
      else for (const x of M.escolhas || []) for (const o of x.opcoes) mudancas(o.mudancas, `benefício "${o.nome}"`);
    }
  }
  if (!Array.isArray(G.passos)) { err('falta "passos" (lista)'); return erros; }
  G.passos.forEach((s, i) => {
    const onde = `passo ${i + 1}`;
    if (!obj(s) || !TIPOS.includes(s.tipo)) { err(`${onde}: tipo "${s?.tipo}" não existe (${TIPOS.join(', ')})`); return; }
    if (s.tipo !== 'numeros' && !s.titulo) err(`${onde}: falta "titulo"`);
    condicao(s.so, onde); niveis(s.niveis, onde);
    if (s.niveis_por !== undefined) { if (!obj(s.niveis_por)) err(`${onde}: "niveis_por" precisa ser um objeto`); else Object.values(s.niveis_por).forEach(l => niveis(l, onde)); }
    if (['caracteristicas', 'subclasse', 'anotar', 'linhas', 'numeros'].includes(s.tipo) || (s.tipo === 'texto' && s.linha)) existe(s.campo, onde, TEXTO);
    if (['classe', 'poder', 'dominio'].includes(s.tipo) && !multi) err(`${onde}: precisa de "multiclasse"`);
    if (s.tipo === 'somar') {
      if (!Array.isArray(s.campos) || !s.campos.length) err(`${onde}: falta "campos"`); else s.campos.forEach(c => existe(c, onde, NUMERO));
      if (!(s.pontos > 0 && s.pontos <= 50)) err(`${onde}: "pontos" precisa ser um número de 1 a 50`);
      for (const k of ['valor', 'por_campo']) numero(s[k], `${onde}: "${k}"`);
      if (typeof s.limite === 'string') { try { avaliar(s.limite, { nivel: 1 }); } catch (e) { err(`${onde}: "limite": ${e.message}`); } } else numero(s.limite, `${onde}: "limite"`);
      for (const k of ['alternativa', 'meia']) if (s[k] !== undefined) { if (!obj(s[k])) err(`${onde}: "${k}" precisa ser um objeto`); else existe(s[k].campo, onde, ['area']); }
    }
    if (s.tipo === 'vida') {
      existe(s.campo, onde, ['numero']); for (const k of ['dado', 'minimo']) numero(s[k], `${onde}: "${k}"`);
      if (s.soma !== undefined && ![...atributos, ...campos].some(c => c.id === s.soma)) err(`${onde}: "${s.soma}" não existe na ficha`);
      if (s.extras !== undefined && !(Array.isArray(s.extras) && s.extras.every(x => obj(x) && Number.isFinite(x.valor)))) err(`${onde}: "extras" precisa ser uma lista com "valor"`); else for (const x of s.extras || []) condicao(x.so, onde);
    }
    if (s.tipo === 'linhas') { if (!Array.isArray(s.itens) || !s.itens.every(x => obj(x) && x.rotulo)) err(`${onde}: "itens" precisa ser uma lista com "rotulo"`); else for (const x of s.itens) { condicao(x.so, onde); niveis(x.niveis, onde); if (x.niveis_por !== undefined && !(obj(x.niveis_por) && Object.values(x.niveis_por).every(Array.isArray))) err(`${onde}: "niveis_por" precisa ser um objeto de listas`); } }
    if (s.tipo === 'anotar') {
      if (s.opcoes !== undefined && !(Array.isArray(s.opcoes) && s.opcoes.every(x => obj(x) && x.nome))) err(`${onde}: "opcoes" precisa ser uma lista com "nome"`);
      if (s.sugestoes !== undefined && !(obj(s.sugestoes) && typeof s.sugestoes.secao === 'string' && (s.sugestoes.igual === undefined || obj(s.sugestoes.igual)))) err(`${onde}: "sugestoes" precisa de "secao"`);
    }
  });
  return erros;
}
