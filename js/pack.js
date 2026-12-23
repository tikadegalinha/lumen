// Lumen: pacotes de sistema.
// O app não conhece nenhum sistema: tudo vem de um pacote JSON.
import { analisar, avaliar, variaveis, ErroDeRolagem } from './dice.js';
import { errosDoNivel } from './nivel-regras.js';

export const VERSAO_FORMATO = 1;

// o pacote pode vir de outra pessoa (mesa online) e estes valores entram direto no desenho da ficha
const naoNumero = (v) => v !== undefined && v !== null && !(typeof v !== 'object' && Number.isFinite(Number(v)));
const RE_ID = /^[a-z_][a-z0-9_]*$/;
const TIPOS_ATRIBUTO = ['numero', 'texto', 'caixa', 'lista', 'area'];
// variáveis que a fórmula de dano do ataque pode usar, vindas da rolagem de ataque
export const VARS_ATAQUE = ['ataque_total', 'ataque_maior', 'ataque_menor', 'ataque_d1', 'ataque_d2', 'ataque_natural', 'ataque_critico'];
// opções de lista podem ser texto ou { valor, nome }
export const valorOpcao = (o) => (o && typeof o === 'object' ? o.valor : o);
export const nomeOpcao = (o) => (o && typeof o === 'object' ? (o.nome ?? String(o.valor)) : String(o));

// Valida um pacote. Devolve { ok, erros: [texto], avisos: [texto] }.
export function validarPacote(p) {
  const erros = [], avisos = [];
  const err = (m) => erros.push(m);
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { ok: false, erros: ['O pacote precisa ser um objeto JSON'], avisos };

  for (const campo of ['id', 'nome', 'versao']) {
    if (typeof p[campo] !== 'string' || !p[campo].trim()) err(`Falta "${campo}" (texto)`);
  }
  if (p.id && !/^[a-z0-9-]+$/.test(p.id)) err('"id" só pode ter letras minúsculas, números e hífen');
  if (!p.licenca) avisos.push('Sem "licenca": diga de onde vem o conteúdo');

  const ficha = p.ficha;
  if (!ficha || typeof ficha !== 'object') { err('Falta "ficha"'); return { ok: false, erros, avisos }; }

  const ids = new Set();
  const registrar = (id, onde) => {
    if (typeof id !== 'string' || !RE_ID.test(id)) err(`${onde}: id "${id}" inválido (use minúsculas, números e _)`);
    else if (ids.has(id)) err(`${onde}: id "${id}" repetido`);
    else ids.add(id);
  };

  const atributos = Array.isArray(ficha.atributos) ? ficha.atributos : (err('"ficha.atributos" precisa ser uma lista'), []);
  atributos.forEach((a, i) => {
    registrar(a.id, `atributo ${i + 1}`);
    if (!a.nome) err(`atributo "${a.id}": falta "nome"`);
    if (a.tipo && !TIPOS_ATRIBUTO.includes(a.tipo)) err(`atributo "${a.id}": tipo "${a.tipo}" não existe (${TIPOS_ATRIBUTO.join(', ')})`);
    if (a.tipo === 'lista' && !Array.isArray(a.opcoes)) err(`atributo "${a.id}": tipo lista precisa de "opcoes"`);
    for (const k of ['min', 'max', 'passo', 'linhas']) if (naoNumero(a[k])) err(`atributo "${a.id}": "${k}" precisa ser um número`);
  });

  // cada condição do pacote vira cond_<id> (1 se o personagem está com ela)
  (p.condicoes || []).forEach(c => { if (c?.id) ids.add('cond_' + c.id); });
  const campos = Array.isArray(ficha.campos) ? ficha.campos : [];
  campos.forEach((c, i) => {
    registrar(c.id, `campo ${i + 1}`);
    if (!c.nome) err(`campo "${c.id}": falta "nome"`);
    if (c.tipo === 'recurso') {
      if (!c.max) err(`campo "${c.id}": recurso precisa de "max"`);
      if (c.inicial !== undefined && !Number.isFinite(c.inicial)) err(`campo "${c.id}": "inicial" precisa ser um número`);
      // o valor atual do recurso fica disponível como <id>_atual
      if (c.id) { ids.add(`${c.id}_atual`); ids.add(`${c.id}_max`); }
    } else if (!c.formula) err(`campo "${c.id}": falta "formula"`);
  });

  // Fórmulas: sintaxe, variáveis conhecidas e ciclos
  const deps = {};
  for (const c of campos) {
    for (const chave of ['formula', 'max']) {
      if (!c[chave]) continue;
      try {
        const vs = variaveis(c[chave]);
        if (contemDado(c[chave])) err(`campo "${c.id}": fórmula da ficha não pode rolar dados`);
        for (const v of vs) if (!ids.has(v)) err(`campo "${c.id}": "${v}" não existe na ficha`);
        deps[c.id] = [...(deps[c.id] || []), ...vs];
      } catch (e) { err(`campo "${c.id}": ${e.message}`); }
    }
  }
  const ciclo = acharCiclo(deps);
  if (ciclo) err(`Fórmulas em círculo: ${ciclo.join(' → ')}`);

  // Rolagens prontas da ficha
  (ficha.rolagens || []).forEach((r, i) => {
    if (!r.nome || !r.formula) { err(`rolagem ${i + 1}: precisa de "nome" e "formula"`); return; }
    try { for (const v of variaveis(r.formula)) if (!ids.has(v)) err(`rolagem "${r.nome}": "${v}" não existe na ficha`); }
    catch (e) { err(`rolagem "${r.nome}": ${e.message}`); }
  });

  // Ataques da ficha (usados pelo mapa)
  const municoes = new Set((ficha.municoes || []).map(m => m.id));
  (ficha.ataques || []).forEach((a, i) => {
    if (!a.nome || !a.ataque) { err(`ataque ${i + 1}: precisa de "nome" e "ataque"`); return; }
    for (const k of ['ataque', 'dano']) {
      if (!a[k]) continue;
      try { for (const v of variaveis(a[k])) if (!ids.has(v) && !(k === 'dano' && VARS_ATAQUE.includes(v))) err(`ataque "${a.nome}": "${v}" não existe na ficha`); }
      catch (e) { err(`ataque "${a.nome}": ${e.message}`); }
    }
    if (naoNumero(a.alcance)) err(`ataque "${a.nome}": "alcance" precisa ser um número`);
    if (a.municao && !municoes.has(a.municao)) err(`ataque "${a.nome}": munição "${a.municao}" não está em ficha.municoes`);
    for (const r of Object.keys(a.custo || {})) if (!campos.some(c => c.id === r && c.tipo === 'recurso')) err(`ataque "${a.nome}": custo em "${r}", que não é recurso`);
  });

  // seções da ficha (opcional): a ordem em que a ficha aparece, como na ficha oficial
  const BLOCOS = ['recursos', 'ataques', 'rolagens', 'condicoes', 'municao', 'notas'];
  if (ficha.secoes !== undefined) {
    if (!Array.isArray(ficha.secoes)) err('"ficha.secoes" precisa ser uma lista');
    else ficha.secoes.forEach((sec, i) => {
      if (!sec || typeof sec !== 'object') { err(`seção ${i + 1}: precisa ser um objeto`); return; }
      if (naoNumero(sec.colunas)) err(`seção ${i + 1}: "colunas" precisa ser um número`);
      if (sec.bloco && !BLOCOS.includes(sec.bloco)) err(`seção ${i + 1}: bloco "${sec.bloco}" não existe (${BLOCOS.join(', ')})`);
      for (const id of sec.itens || []) if (!atributos.some(a => a.id === id) && !campos.some(c => c.id === id)) err(`seção "${sec.titulo || i + 1}": "${id}" não é atributo nem campo`);
    });
  }

  // tutorial da ficha (opcional): passos { secao: título de uma seção, texto }
  if (ficha.tutorial !== undefined) {
    if (!Array.isArray(ficha.tutorial)) err('"ficha.tutorial" precisa ser uma lista');
    else ficha.tutorial.forEach((t, i) => {
      if (!t || typeof t.texto !== 'string' || !t.texto.trim()) { err(`tutorial, passo ${i + 1}: precisa de "texto"`); return; }
      if (t.secao && !(ficha.secoes || []).some(s => s.titulo === t.secao)) avisos.push(`tutorial, passo ${i + 1}: a seção "${t.secao}" não existe na ficha`);
    });
  }

  // subida de nível (opcional): o guia só aparece nos pacotes que têm esta chave
  if (p.nivel !== undefined) erros.push(...errosDoNivel(p.nivel, atributos, campos));

  if (p.dados?.padrao) { try { analisar(p.dados.padrao); } catch (e) { err(`dados.padrao: ${e.message}`); } }
  if (p.combate?.iniciativa) {
    try { for (const v of variaveis(p.combate.iniciativa)) if (!ids.has(v)) err(`combate.iniciativa: "${v}" não existe na ficha`); }
    catch (e) { err(`combate.iniciativa: ${e.message}`); }
  }

  (p.condicoes || []).forEach((c, i) => { if (!c.id || !c.nome) err(`condição ${i + 1}: precisa de "id" e "nome"`); });

  if (p.compendio) {
    for (const k of Object.keys(p.compendio)) {
      if (!Array.isArray(p.compendio[k])) err(`compendio.${k} precisa ser uma lista`);
    }
  }
  return { ok: erros.length === 0, erros, avisos };
}

function contemDado(texto) {
  let achou = false;
  (function andar(n) {
    if (!n || achou) return;
    if (n.k === 'dado') achou = true;
    andar(n.a); andar(n.b); (n.args || []).forEach(andar);
  })(analisar(texto));
  return achou;
}

function acharCiclo(deps) {
  const estado = {};
  const pilha = [];
  function visitar(n) {
    if (estado[n] === 2) return null;
    if (estado[n] === 1) return [...pilha.slice(pilha.indexOf(n)), n];
    estado[n] = 1; pilha.push(n);
    for (const d of deps[n] || []) { const c = visitar(d); if (c) return c; }
    pilha.pop(); estado[n] = 2;
    return null;
  }
  for (const n of Object.keys(deps)) { const c = visitar(n); if (c) return c; }
  return null;
}

// ---------- Ordem da ficha ----------

const TITULOS_BLOCO = { recursos: 'Recursos', municao: 'Munição', ataques: 'Ataques', rolagens: 'Rolagens', condicoes: 'Condições', notas: 'Anotações' };

// As seções na ordem em que a ficha aparece (na tela e no PDF): as do pacote e, depois, o que nenhuma delas pegou.
// Devolve [{ titulo, itens: [ids], recursos: [ids], bloco, colunas, texto, destaque }]. Cada item e bloco aparece uma vez só.
export function secoesDaFicha(pacote) {
  const F = pacote.ficha, campos = F.campos || [];
  const ehRecurso = (id) => campos.some(c => c.id === id && c.tipo === 'recurso');
  const usados = new Set(), blocosUsados = new Set(), secoes = [];
  const por = (titulo, ids, bloco, extra) => {
    const itens = ids.filter(id => !usados.has(id));
    itens.forEach(id => usados.add(id));
    const recursos = itens.filter(ehRecurso);
    if (blocosUsados.has(bloco)) bloco = undefined;
    if (bloco) blocosUsados.add(bloco);
    if (bloco === 'recursos') { bloco = undefined; for (const c of campos) if (c.tipo === 'recurso' && !usados.has(c.id)) { usados.add(c.id); recursos.push(c.id); } }
    secoes.push({ titulo, itens: itens.filter(id => !ehRecurso(id)), recursos, bloco, ...extra });
  };
  for (const s of F.secoes || []) por(s.titulo, s.itens || [], s.bloco, { colunas: s.colunas, texto: s.texto, destaque: s.destaque });
  const grupos = new Map();
  const noGrupo = (g, id) => { if (!grupos.has(g)) grupos.set(g, []); grupos.get(g).push(id); };
  for (const a of F.atributos) if (!usados.has(a.id)) noGrupo(a.grupo || 'Ficha', a.id);
  for (const c of campos) if (!usados.has(c.id) && c.tipo !== 'recurso' && !c.oculto) noGrupo(c.grupo || 'Calculado', c.id);
  for (const [g, ids] of grupos) por(g, ids);
  for (const b of Object.keys(TITULOS_BLOCO)) if (!blocosUsados.has(b)) por(TITULOS_BLOCO[b], [], b);
  return secoes;
}

// ---------- Personagens ----------

export function novoPersonagem(pacote, nome = 'Novo personagem') {
  const valores = {};
  for (const a of pacote.ficha.atributos) {
    valores[a.id] = a.padrao ?? (a.tipo === 'texto' || a.tipo === 'area' ? '' : a.tipo === 'caixa' ? false : a.tipo === 'lista' ? (valorOpcao(a.opcoes?.[0]) ?? '') : 0);
  }
  const p = {
    id: 'p_' + Math.random().toString(36).slice(2, 10),
    nome, pacote: pacote.id, valores, recursos: {}, condicoes: [], notas: '',
    municao: Object.fromEntries((pacote.ficha.municoes || []).map(m => [m.id, m.padrao ?? 0])),
  };
  const calc = calcularFicha(pacote, p);
  // recurso começa cheio, a não ser que o pacote diga outro valor em "inicial" (ex.: vida temporária)
  for (const c of pacote.ficha.campos || []) if (c.tipo === 'recurso') p.recursos[c.id] = c.inicial ?? calc[`${c.id}_max`] ?? 0;
  return p;
}

// Calcula todos os campos. Devolve um mapa id -> valor (recursos: id, id_max, id_atual).
export function calcularFicha(pacote, personagem) {
  const vals = {};
  for (const a of pacote.ficha.atributos) {
    const v = personagem.valores[a.id];
    if (a.tipo === 'caixa') vals[a.id] = v ? 1 : 0;
    else if (a.tipo === 'numero') vals[a.id] = Number(v) || 0;
    else if (a.tipo === 'lista' && v !== '' && v !== null && !isNaN(Number(v))) vals[a.id] = Number(v);
    else vals[a.id] = v;
  }
  for (const c of pacote.condicoes || []) vals['cond_' + c.id] = (personagem.condicoes || []).includes(c.id) ? 1 : 0;
  const campos = pacote.ficha.campos || [];
  for (const c of campos) if (c.tipo === 'recurso') vals[`${c.id}_atual`] = Number(personagem.recursos?.[c.id] ?? 0);
  const pendentes = new Map(campos.map(c => [c.id, c]));
  let progresso = true;
  while (pendentes.size && progresso) {
    progresso = false;
    for (const [id, c] of pendentes) {
      const formula = c.tipo === 'recurso' ? c.max : c.formula;
      const precisa = variaveis(formula);
      if (precisa.every(v => v in vals)) {
        let total;
        try { total = avaliar(formula, vals).total; } catch (e) { total = 0; }
        if (c.tipo === 'recurso') { vals[`${id}_max`] = total; vals[id] = vals[`${id}_atual`]; }
        else vals[id] = total;
        pendentes.delete(id); progresso = true;
      }
    }
  }
  return vals;
}

// Rola uma expressão no contexto de um personagem.
export function variaveisDoPersonagem(pacote, personagem) {
  return personagem && pacote ? calcularFicha(pacote, personagem) : {};
}

export { ErroDeRolagem };
