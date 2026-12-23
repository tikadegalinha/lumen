// Lumen: imagens das cenas guardadas, fora do estado principal.
// Uma imagem de mapa pesa até 900 mil letras. Dentro das cenas, poucas delas lotavam o navegador (5 MB)
// e a conta online (1 MB por documento). Aqui cada uma fica no IndexedDB, e a cena guarda só "@img:<id>".
import { novoId } from './store.js';
import { imagemDeFundo } from './biblioteca.js';

const MARCA = '@img:', LIMITE = 900000;
let abrindo = null;
function banco() {
  abrindo ||= new Promise((ok, erro) => {
    const r = indexedDB.open('lumen-imagens', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('imagens');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  }).catch((e) => { abrindo = null; throw e; });
  return abrindo;
}
async function pedir(modo, f) {
  const t = (await banco()).transaction('imagens', modo), r = f(t.objectStore('imagens'));
  return new Promise((ok, erro) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => erro(t.error); });
}
export const lerImagem = (id) => pedir('readonly', s => s.get(id)).catch(() => undefined);
export const gravarImagem = (id, src) => pedir('readwrite', s => s.put(src, id));
export const apagarImagem = (id) => pedir('readwrite', s => s.delete(id)).catch(() => {});

export const idDaImagem = (fundo) => (typeof fundo === 'string' && fundo.startsWith(MARCA) ? fundo.slice(MARCA.length) : null);
export const imagensDasCenas = (cenas = []) => new Set(cenas.map(c => idDaImagem(c.cfg?.fundo)).filter(Boolean));

// O id vem do conteúdo: a mesma imagem em duas cenas, ou em dois aparelhos, ocupa um lugar só.
async function idDe(src) {
  if (!globalThis.crypto?.subtle) return novoId('i');
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(src));
  return [...new Uint8Array(h)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Tira a imagem de dentro das cenas. Se o navegador não deixar gravar, a cena fica como estava.
export async function separarImagens(cenas) {
  let mudaram = false;
  for (const c of cenas) {
    let src = c.cfg?.fundo;
    if (!src?.startsWith('data:')) continue;
    try {
      if (src.length > LIMITE) src = await imagemDeFundo(await (await fetch(src)).blob(), LIMITE);
      const id = await idDe(src);
      await gravarImagem(id, src);
      c.cfg.fundo = MARCA + id;
      mudaram = true;
    } catch (e) { console.warn('[imagens]', e); }
  }
  return mudaram;
}
