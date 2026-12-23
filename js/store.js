// Lumen: estado salvo no navegador (localStorage).
// Na etapa 2 o mesmo estado passa a ser sincronizado online.

const CHAVE = 'lumen.v1';
const ouvintes = new Set();

const inicial = () => ({
  jogador: '',
  pacoteAtivo: 'exemplo-d20',
  pacotesImportados: [],
  pacotesMesa: {},     // pacotes que vieram do mestre de uma mesa online (só neste aparelho)
  apagados: {},        // id -> hora dos personagens apagados, para não voltarem por outro aparelho
  personagens: [],
  mesa: { mostrarGrade: true, tamanhoCasa: 70, fundo: null, fundoLargura: 0, fundoAltura: 0, tokens: [] },
  chat: [],
});

function carregar() {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE));
    if (salvo && typeof salvo === 'object') {
      const base = inicial();
      return { ...base, ...salvo, mesa: { ...base.mesa, ...(salvo.mesa || {}) } };
    }
  } catch { /* estado corrompido: começa de novo */ }
  // primeira vez neste aparelho: começa só com as abas essenciais (js/comeco.js)
  return { ...inicial(), comeco: { abas: [] } };
}

export const estado = carregar();

let agendado = null;
export function salvar() {
  clearTimeout(agendado);
  agendado = setTimeout(salvarJa, 150);
}
// grava na hora; devolve false se não coube no aparelho
export function salvarJa() {
  clearTimeout(agendado);
  try {
    localStorage.setItem(CHAVE, JSON.stringify(estado));
    return true;
  } catch (e) {
    ouvintes.forEach(f => f({ tipo: 'erro-salvar', erro: e }));
    return false;
  }
}

export function mudou(oque) {
  salvar();
  ouvintes.forEach(f => f({ tipo: oque }));
}

export function ouvir(f) { ouvintes.add(f); return () => ouvintes.delete(f); }

export function novoId(prefixo) { return prefixo + '_' + Math.random().toString(36).slice(2, 10); }
