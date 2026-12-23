// Lumen: motor de expressões e dados.
// Uma única gramática serve para rolagens ("2d6+{mod_for}") e para fórmulas
// de ficha ("floor((for-10)/2)"). Não usa eval.
//
// Dados aceitos:
//   NdS           2d6, d20, 1d100, d%
//   NdF           dados FATE (-1, 0, +1)
//   Nd[a,b,c]     faces personalizadas, ex.: 2d[0,0,1,1,2,3]
// Modificadores (depois do dado, em qualquer ordem):
//   khN / kh      manter os N maiores (k = kh)
//   klN           manter os N menores
//   dhN / dlN     descartar os N maiores / menores
//   !  !>=N       explode no máximo (ou na condição)
//   r<=N / rN     rola de novo uma vez quando bate a condição
//   >=N >N <=N <N =N   parada de sucessos: conta quantos dados passam
//   fN / f<=N     (com sucessos) cada falha crítica tira 1 sucesso
// Expressões: + - * / ( ), números, variáveis (nome ou {nome}),
// comparações (== != < <= > >=), funções floor ceil round abs min max if.

const MAX_DADOS = 1000;
const MAX_EXPLOSOES = 100;
const MAX_FACES = 10000; // cada face ocupa memória: um d999999999 travaria a página

export class ErroDeRolagem extends Error {}

export function rngPadrao(lados) {
  const buf = new Uint32Array(1);
  const limite = Math.floor(0x100000000 / lados) * lados;
  let x;
  do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limite);
  return (x % lados) + 1;
}

// ---------- Tokenizador ----------

const RE_DADO = /^(\d*|\{[^}]+\})d(%|F|\d+|\[[^\]]*\]|\{[^}]+\})/;
const RE_NUM = /^\d+(\.\d+)?/;
const RE_ID = /^[A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_]*/;
const RE_COMP = /^(>=|<=|=|>|<)?(-?\d+)/;

function lerCondicao(s, padraoOp) {
  const m = s.match(RE_COMP);
  if (!m) return null;
  return { op: m[1] || padraoOp, valor: Number(m[2]), tam: m[0].length };
}

function tokenizar(texto) {
  const toks = [];
  let i = 0;
  const s = texto;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const resto = s.slice(i);
    let m;
    if ((m = resto.match(RE_DADO))) {
      const tok = { t: 'dado', qtd: m[1] === '' ? 1 : m[1].startsWith('{') ? 0 : Number(m[1]), texto: m[0] };
      if (m[1].startsWith('{')) tok.qtdVar = m[1].slice(1, -1).trim();
      const lados = m[2];
      if (lados.startsWith('{')) { tok.facesVar = lados.slice(1, -1).trim(); tok.faces = []; }
      else if (lados === '%') tok.faces = intervalo(1, 100);
      else if (lados === 'F') tok.faces = [-1, 0, 1];
      else if (lados.startsWith('[')) {
        const faces = lados.slice(1, -1).split(',').map(x => x.trim()).filter(x => x !== '');
        if (!faces.length || faces.some(f => !/^-?\d+(\.\d+)?$/.test(f)))
          throw new ErroDeRolagem(`Faces inválidas em ${m[0]}`);
        tok.faces = faces.map(Number);
      } else {
        const n = Number(lados);
        if (n < 1) throw new ErroDeRolagem(`Dado sem faces: ${m[0]}`);
        if (n > MAX_FACES) throw new ErroDeRolagem(`Dado com faces demais: ${m[0]}`);
        tok.faces = intervalo(1, n);
      }
      i += m[0].length;
      // modificadores
      for (;;) {
        const r = s.slice(i);
        let mm;
        if ((mm = r.match(/^(kh|kl|dh|dl|k)(\d*)/))) {
          tok.manter = { modo: mm[1] === 'k' ? 'kh' : mm[1], n: mm[2] === '' ? 1 : Number(mm[2]) };
          i += mm[0].length; tok.texto += mm[0];
        } else if (r[0] === '!') {
          const cond = lerCondicao(r.slice(1), '>=');
          tok.explode = cond ? { op: cond.op, valor: cond.valor } : { op: '>=', valor: tok.facesVar ? 'max' : Math.max(...tok.faces) };
          const tam = 1 + (cond ? cond.tam : 0);
          tok.texto += r.slice(0, tam); i += tam;
        } else if (r[0] === 'r' && /^r(>=|<=|=|>|<)?-?\d/.test(r)) {
          const cond = lerCondicao(r.slice(1), '=');
          tok.rerrola = { op: cond.op, valor: cond.valor };
          tok.texto += r.slice(0, 1 + cond.tam); i += 1 + cond.tam;
        } else if (r[0] === 'f' && tok.sucesso && /^f(>=|<=|=|>|<)?-?\d/.test(r)) {
          const cond = lerCondicao(r.slice(1), '=');
          tok.falha = { op: cond.op, valor: cond.valor };
          tok.texto += r.slice(0, 1 + cond.tam); i += 1 + cond.tam;
        } else if (/^(>=|<=|>|<|=)-?\d/.test(r) && !/^==/.test(r)) {
          const cond = lerCondicao(r, '=');
          tok.sucesso = { op: cond.op, valor: cond.valor };
          tok.texto += r.slice(0, cond.tam); i += cond.tam;
        } else break;
      }
      toks.push(tok);
      continue;
    }
    if ((m = resto.match(RE_NUM))) { toks.push({ t: 'num', v: Number(m[0]) }); i += m[0].length; continue; }
    if (c === '{') {
      const fim = s.indexOf('}', i);
      if (fim < 0) throw new ErroDeRolagem('Falta fechar "}"');
      toks.push({ t: 'id', v: s.slice(i + 1, fim).trim() });
      i = fim + 1; continue;
    }
    if ((m = resto.match(RE_ID))) { toks.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
    const op2 = s.slice(i, i + 2);
    if (['==', '!=', '>=', '<=', '&&', '||'].includes(op2)) { toks.push({ t: 'op', v: op2 }); i += 2; continue; }
    if ('+-*/()<>,!'.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue; }
    throw new ErroDeRolagem(`Caractere inesperado: "${c}"`);
  }
  return toks;
}

function intervalo(a, b) { const r = []; for (let x = a; x <= b; x++) r.push(x); return r; }

// ---------- Parser (descida recursiva) ----------

export function analisar(texto) {
  const toks = tokenizar(String(texto));
  let p = 0;
  const olhar = () => toks[p];
  const eh = (v) => toks[p] && toks[p].t === 'op' && toks[p].v === v;
  const esperar = (v) => { if (!eh(v)) throw new ErroDeRolagem(`Esperava "${v}"`); p++; };

  function ou() { let e = e_(); while (eh('||')) { p++; e = { k: 'bin', op: '||', a: e, b: e_() }; } return e; }
  function e_() { let e = comp(); while (eh('&&')) { p++; e = { k: 'bin', op: '&&', a: e, b: comp() }; } return e; }
  function comp() {
    let e = soma();
    while (olhar() && olhar().t === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(olhar().v)) {
      const op = toks[p++].v; e = { k: 'bin', op, a: e, b: soma() };
    }
    return e;
  }
  function soma() {
    let e = prod();
    while (eh('+') || eh('-')) { const op = toks[p++].v; e = { k: 'bin', op, a: e, b: prod() }; }
    return e;
  }
  function prod() {
    let e = unario();
    while (eh('*') || eh('/')) { const op = toks[p++].v; e = { k: 'bin', op, a: e, b: unario() }; }
    return e;
  }
  function unario() {
    if (eh('-')) { p++; return { k: 'neg', a: unario() }; }
    if (eh('+')) { p++; return unario(); }
    if (eh('!')) { p++; return { k: 'nao', a: unario() }; }
    return primario();
  }
  function primario() {
    const t = olhar();
    if (!t) throw new ErroDeRolagem('Expressão incompleta');
    if (t.t === 'num') { p++; return { k: 'num', v: t.v }; }
    if (t.t === 'dado') { p++; return { k: 'dado', d: t }; }
    if (t.t === 'id') {
      p++;
      if (eh('(')) {
        p++; const args = [];
        if (!eh(')')) { args.push(ou()); while (eh(',')) { p++; args.push(ou()); } }
        esperar(')');
        return { k: 'fn', nome: t.v.toLowerCase(), args };
      }
      return { k: 'var', nome: t.v };
    }
    if (eh('(')) { p++; const e = ou(); esperar(')'); return e; }
    throw new ErroDeRolagem(`Não entendi "${t.v ?? t.texto}"`);
  }

  if (!toks.length) throw new ErroDeRolagem('Expressão vazia');
  const arvore = ou();
  if (p < toks.length) throw new ErroDeRolagem(`Sobrou texto: "${toks[p].v ?? toks[p].texto}"`);
  return arvore;
}

// Variáveis usadas por uma expressão (para ordenar as fórmulas da ficha).
export function variaveis(texto) {
  const out = new Set();
  (function andar(n) {
    if (!n) return;
    if (n.k === 'var') out.add(n.nome);
    if (n.k === 'dado' && n.d.qtdVar) out.add(n.d.qtdVar);
    if (n.k === 'dado' && n.d.facesVar) out.add(n.d.facesVar);
    if (n.a) andar(n.a);
    if (n.b) andar(n.b);
    if (n.args) n.args.forEach(andar);
  })(analisar(texto));
  return [...out];
}

// ---------- Avaliação ----------

function testa(cond, v) {
  switch (cond.op) {
    case '>=': return v >= cond.valor;
    case '>': return v > cond.valor;
    case '<=': return v <= cond.valor;
    case '<': return v < cond.valor;
    default: return v === cond.valor;
  }
}

function rolarDado(d, rng, vars = {}) {
  if (d.qtdVar !== undefined) {
    if (!(d.qtdVar in vars)) throw new ErroDeRolagem(`Valor desconhecido: ${d.qtdVar}`);
    d = { ...d, qtd: Math.max(0, Math.floor(Number(vars[d.qtdVar]) || 0)) };
  }
  if (d.facesVar !== undefined) {
    if (!(d.facesVar in vars)) throw new ErroDeRolagem(`Valor desconhecido: ${d.facesVar}`);
    const n = Math.floor(Number(vars[d.facesVar]) || 0);
    if (n > MAX_FACES) throw new ErroDeRolagem(`Dado com faces demais: ${d.texto}`);
    if (n < 1 || n > 1000) throw new ErroDeRolagem(`Dado de ${n} faces em ${d.texto}`);
    d = { ...d, faces: intervalo(1, n), texto: d.texto.replace(/d\{[^}]+\}/, 'd' + n) };
    if (d.explode?.valor === 'max') d.explode = { ...d.explode, valor: n };
  }
  if (d.qtd > MAX_DADOS) throw new ErroDeRolagem(`Dados demais (máximo ${MAX_DADOS})`);
  const rolaUm = () => d.faces[rng(d.faces.length) - 1];
  if (d.explode && d.faces.every(f => testa(d.explode, f)))
    throw new ErroDeRolagem(`${d.texto} explodiria para sempre`);
  const dados = [];
  for (let i = 0; i < d.qtd; i++) {
    let v = rolaUm();
    const reg = { v, mantido: true };
    if (d.rerrola && testa(d.rerrola, v)) { reg.antes = v; v = rolaUm(); reg.v = v; }
    dados.push(reg);
    if (d.explode) {
      let n = 0, atual = v;
      while (testa(d.explode, atual) && n < MAX_EXPLOSOES) {
        atual = rolaUm(); n++;
        dados.push({ v: atual, mantido: true, explodiu: true });
      }
    }
  }
  if (d.manter) {
    const ordem = dados.map((x, i) => i).sort((a, b) => dados[a].v - dados[b].v);
    const n = Math.min(d.manter.n, dados.length);
    let descartar;
    if (d.manter.modo === 'kh') descartar = ordem.slice(0, dados.length - n);
    else if (d.manter.modo === 'kl') descartar = ordem.slice(n);
    else if (d.manter.modo === 'dh') descartar = ordem.slice(dados.length - n);
    else descartar = ordem.slice(0, n);
    descartar.forEach(i => { dados[i].mantido = false; });
  }
  let total;
  const mantidos = dados.filter(x => x.mantido);
  if (d.sucesso) {
    total = 0;
    for (const x of mantidos) {
      if (testa(d.sucesso, x.v)) { x.sucesso = true; total++; }
      else if (d.falha && testa(d.falha, x.v)) { x.falha = true; total--; }
    }
  } else total = mantidos.reduce((s, x) => s + x.v, 0);
  if (!dados.length) total = 0;
  return { notacao: d.texto, faces: d.faces, dados, total, sucessos: !!d.sucesso, fate: d.faces.length === 3 && d.faces[0] === -1 };
}

const FUNCOES = {
  floor: (a) => Math.floor(a), ceil: (a) => Math.ceil(a), round: (a) => Math.round(a),
  abs: (a) => Math.abs(a), min: (...a) => Math.min(...a), max: (...a) => Math.max(...a),
  if: (c, a, b) => (c ? a : b), se: (c, a, b) => (c ? a : b),
};

export function avaliar(arvoreOuTexto, vars = {}, rng = rngPadrao) {
  const arvore = typeof arvoreOuTexto === 'string' ? analisar(arvoreOuTexto) : arvoreOuTexto;
  const rolagens = [];
  function ev(n) {
    switch (n.k) {
      case 'num': return n.v;
      case 'var': {
        if (!(n.nome in vars)) throw new ErroDeRolagem(`Valor desconhecido: ${n.nome}`);
        const v = Number(vars[n.nome]);
        return Number.isFinite(v) ? v : 0;
      }
      case 'dado': { const r = rolarDado(n.d, rng, vars); rolagens.push(r); return r.total; }
      case 'neg': return -ev(n.a);
      case 'nao': return ev(n.a) ? 0 : 1;
      case 'fn': {
        const f = FUNCOES[n.nome];
        if (!f) throw new ErroDeRolagem(`Função desconhecida: ${n.nome}`);
        if (n.nome === 'if' || n.nome === 'se') {
          if (n.args.length !== 3) throw new ErroDeRolagem('if precisa de 3 valores');
          return ev(n.args[0]) ? ev(n.args[1]) : ev(n.args[2]);
        }
        return f(...n.args.map(ev));
      }
      case 'bin': {
        const a = ev(n.a), b = ev(n.b);
        switch (n.op) {
          case '+': return a + b; case '-': return a - b; case '*': return a * b;
          case '/': if (b === 0) throw new ErroDeRolagem('Divisão por zero'); return a / b;
          case '==': return a === b ? 1 : 0; case '!=': return a !== b ? 1 : 0;
          case '<': return a < b ? 1 : 0; case '<=': return a <= b ? 1 : 0;
          case '>': return a > b ? 1 : 0; case '>=': return a >= b ? 1 : 0;
          case '&&': return a && b ? 1 : 0; case '||': return a || b ? 1 : 0;
        }
      }
    }
    throw new ErroDeRolagem('Expressão inválida');
  }
  const total = ev(arvore);
  return { total: Math.round(total * 1000) / 1000, rolagens };
}

// Atalho para o chat: rola um texto e devolve o resultado com detalhes.
export function rolar(texto, vars = {}, rng = rngPadrao) {
  const r = avaliar(String(texto), vars, rng);
  return { expressao: String(texto), ...r };
}

// Contexto para as regras de crítico e falha do pacote:
// natural (primeiro dado mantido), total, d1, d2… (dados mantidos em ordem), maior, menor, iguais (1 se todos iguais), qtd_dados
export function contextoDados(r) {
  const vs = r.rolagens.flatMap(x => x.dados.filter(d => d.mantido).map(d => d.v));
  const ctx = { natural: vs[0] ?? 0, total: r.total, maior: vs.length ? Math.max(...vs) : 0, menor: vs.length ? Math.min(...vs) : 0,
    iguais: vs.length > 1 && vs.every(v => v === vs[0]) ? 1 : 0, qtd_dados: vs.length };
  vs.slice(0, 6).forEach((v, i) => { ctx['d' + (i + 1)] = v; });
  return ctx;
}

// Texto curto do detalhe de cada dado, ex.: "4d6kh3 [6, 5, 3, ~~1~~]"
export function descrever(rolagem) {
  const fmt = (x) => {
    let v = rolagem.fate ? (x.v > 0 ? '+' : x.v < 0 ? '−' : '0') : String(x.v);
    if (x.antes !== undefined) v = `${x.antes}→${v}`;
    if (x.explodiu) v += '!';
    if (x.sucesso) v += '✓';
    if (x.falha) v += '✗';
    return x.mantido ? v : `~${v}~`;
  };
  return `${rolagem.notacao} [${rolagem.dados.map(fmt).join(', ')}] = ${rolagem.total}`;
}
