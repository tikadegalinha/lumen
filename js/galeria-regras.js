// Lumen: o que um sistema precisa ter para entrar na galeria da comunidade.
// O arquivo vem de outra pessoa, então é conferido duas vezes: quando chega ao GitHub
// (scripts/galeria.mjs) e de novo no aparelho de quem instala (js/comunidade.js).
import { validarPacote, novoPersonagem, calcularFicha } from './pack.js';

export const MAX_BYTES = 400 * 1024;
export const RE_ID_PACOTE = /^[a-z0-9][a-z0-9-]{1,39}$/;
const PROIBIDAS = ['__proto__', 'constructor', 'prototype'];
const MAX_TEXTO = 20000, MAX_FORMULA = 500, MAX_FUNDO = 12;
const objeto = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// Devolve { ok, erros, avisos, links, resumo }. Nunca lança erro, qualquer que seja o conteúdo.
export function conferirParaGaleria(p, { embutidos = [] } = {}) {
  const erros = [], avisos = [], links = new Set();
  const fim = () => ({ ok: !erros.length, erros, avisos, links: [...links], resumo: erros.length ? null : resumir(p) });
  if (!objeto(p)) { erros.push('O arquivo precisa ser um pacote do Lumen (um objeto JSON)'); return fim(); }

  (function andar(x, fundo) {
    if (fundo > MAX_FUNDO) { erros.push('O arquivo tem listas dentro de listas demais'); return; }
    if (typeof x === 'string') {
      if (x.length > MAX_TEXTO) erros.push(`Há um texto com mais de ${MAX_TEXTO} letras`);
      if (/^\s*data:/i.test(x)) erros.push('A galeria não aceita imagens dentro do pacote');
      for (const [l] of x.matchAll(/(?:https?:\/\/|www\.)[^\s"'<>)]+/gi)) links.add(l);
    } else if (x && typeof x === 'object') {
      for (const k of Object.keys(x)) {
        if (PROIBIDAS.includes(k)) erros.push(`O nome "${k}" não pode ser usado`);
        else andar(x[k], fundo + 1);
      }
    }
  })(p, 0);

  const texto = (k, max) => {
    if (typeof p[k] !== 'string' || !p[k].trim()) erros.push(`Falta "${k}" (texto)`);
    else if (p[k].length > max) erros.push(`"${k}" pode ter até ${max} letras`);
  };
  texto('nome', 60); texto('versao', 20); texto('autor', 80); texto('licenca', 800); texto('descricao', 300);
  if (typeof p.id !== 'string' || !RE_ID_PACOTE.test(p.id)) erros.push('"id" precisa ter de 2 a 40 letras minúsculas, números ou hífens');
  else if (embutidos.includes(p.id)) erros.push(`O id "${p.id}" já é de um sistema que vem com o Lumen. Troque o id`);
  for (const k of Object.keys(p)) if (k.startsWith('_')) erros.push(`"${k}": nomes que começam com _ são reservados`);
  if (p.link_licenca !== undefined && !/^https:\/\/[^\s]+$/.test(String(p.link_licenca))) erros.push('"link_licenca" precisa começar com https://');

  // um item vazio ou do tipo errado quebraria a tela de quem instalou
  const lista = (l, onde, nome = true) => {
    if (l === undefined) return;
    if (!Array.isArray(l)) { erros.push(`"${onde}" precisa ser uma lista`); return; }
    l.forEach((x, i) => {
      if (!objeto(x)) erros.push(`${onde}, item ${i + 1}: precisa ser um objeto`);
      else if (nome && (typeof x.nome !== 'string' || !x.nome.trim())) erros.push(`${onde}, item ${i + 1}: falta "nome"`);
      else for (const k of ['formula', 'max', 'ataque', 'dano', 'cura']) if (typeof x[k] === 'string' && x[k].length > MAX_FORMULA) erros.push(`${onde}, item ${i + 1}: "${k}" é longo demais`);
    });
  };
  for (const k of ['dados', 'grade', 'combate', 'compendio']) if (p[k] !== undefined && !objeto(p[k])) erros.push(`"${k}" precisa ser um objeto`);
  if (!objeto(p.ficha)) erros.push('Falta "ficha"');
  else {
    for (const k of ['atributos', 'campos', 'rolagens', 'ataques', 'municoes']) lista(p.ficha[k], `ficha.${k}`);
    lista(p.ficha.secoes, 'ficha.secoes', false); lista(p.ficha.tutorial, 'ficha.tutorial', false);
    for (const s of Array.isArray(p.ficha.secoes) ? p.ficha.secoes : []) if (s?.itens !== undefined && !Array.isArray(s.itens)) erros.push('ficha.secoes: "itens" precisa ser uma lista');
  }
  lista(p.condicoes, 'condicoes');
  if (objeto(p.compendio)) for (const [secao, l] of Object.entries(p.compendio)) {
    lista(l, `compendio.${secao}`);
    if (Array.isArray(l)) l.forEach((x, i) => {
      if (x?.aplicar !== undefined && !(objeto(x.aplicar) && Object.values(x.aplicar).every(objeto))) erros.push(`compendio.${secao}, item ${i + 1}: "aplicar" inválido`);
    });
  }
  if (erros.length) return fim();

  try {
    const r = validarPacote(p);
    erros.push(...r.erros); avisos.push(...r.avisos);
    if (r.ok) calcularFicha(p, novoPersonagem(p));
  } catch (e) { erros.push(`A ficha não abre: ${e.message}`); }
  return fim();
}

export function resumir(p) {
  return {
    id: p.id, nome: p.nome.trim(), versao: p.versao.trim(), autor: p.autor.trim(), licenca: p.licenca.trim(), descricao: p.descricao.trim(),
    manual: Object.values(p.compendio || {}).reduce((n, l) => n + l.length, 0),
  };
}
