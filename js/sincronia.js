// Lumen: contas da sincronização online (sem tela e sem Firebase, testável no PC).

// ---------- armadilhas escondidas ----------
// O mapa que todos leem vai sem elas. O mestre guarda [posição, desenho] à parte e junta de volta.
export const desenhoSecreto = (d) => d?.t === 'arm' && !!d.o;
export function separarDesenhos(des = []) {
  const publicos = [], segredos = [];
  des.forEach((d, i) => { if (desenhoSecreto(d)) segredos.push([i, d]); else publicos.push(d); });
  return { publicos, segredos };
}
export function juntarDesenhos(publicos = [], segredos = []) {
  const des = [...publicos];
  for (const [i, d] of segredos) des.splice(Math.min(i, des.length), 0, d);
  return des;
}

// ---------- combate ----------
// Quem está escondido aparece na iniciativa sem nome e sem ligação com o token.
export const NOME_ESCONDIDO = 'Alguém escondido';
export function separarCombate(combate, escondidos) {
  const segredos = {};
  const parts = (combate.parts || []).map(p => {
    if (!p.tid || !escondidos.has(p.tid)) return p;
    segredos[p.id] = { tid: p.tid, nome: p.nome };
    return { ...p, tid: null, nome: NOME_ESCONDIDO };
  });
  return { publico: { ...combate, parts }, segredos };
}
export function juntarCombate(publico, segredos = {}) {
  return { ...publico, parts: (publico.parts || []).map(p => (!p.tid && segredos[p.id] ? { ...p, ...segredos[p.id] } : p)) };
}

// ---------- donos do token ----------
// Quem pode mexer num token além do mestre: o dono do token e o dono do personagem ligado a ele.
export function donosDoToken(t, personagens, eu) {
  const donos = new Set();
  if (t.dono) donos.add(t.dono);
  const p = t.cid && personagens.find(x => x.id === t.cid);
  if (p) donos.add(p.dono || eu);
  return [...donos].sort();
}

// ---------- personagens apagados ----------
// "apagados" é { id: hora }. Sem isso, um aparelho que ainda tem o personagem o devolveria à conta.
const MAX_APAGADOS = 1000;
export function juntarApagados(a = {}, b = {}) {
  const tudo = { ...a };
  for (const [id, hora] of Object.entries(b)) tudo[id] = Math.max(tudo[id] || 0, hora);
  return Object.fromEntries(Object.entries(tudo).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, MAX_APAGADOS));
}
// Junta os da nuvem com os que só existem neste aparelho. "falta" diz se a nuvem precisa receber algo de volta.
export function juntarPersonagens(locais, daNuvem = [], apagados = {}, eu) {
  const lista = new Map(daNuvem.filter(p => !apagados[p.id]).map(p => [p.id, p]));
  let falta = lista.size !== daNuvem.length;
  for (const p of locais) {
    if (lista.has(p.id) || apagados[p.id] || (p.dono && p.dono !== eu)) continue;
    lista.set(p.id, p);
    if (!p.demo) falta = true; // os da demonstração ficam só no aparelho
  }
  return { personagens: [...lista.values()].filter(p => !p.dono || p.dono === eu), falta };
}

// ---------- pacote de sistema ----------
// Um documento do Firestore aceita até 1 MiB, então o pacote vai em partes.
const TAM_PARTE = 250000;
export const MAX_PARTES = 12;
export function dividirPacote(pacote) {
  const { _embutido, ...limpo } = pacote;
  const texto = JSON.stringify(limpo), partes = [];
  for (let i = 0; i < texto.length;) {
    let fim = Math.min(texto.length, i + TAM_PARTE);
    // não corta um emoji ao meio
    const c = texto.charCodeAt(fim - 1);
    if (fim < texto.length && c >= 0xd800 && c <= 0xdbff) fim--;
    partes.push(texto.slice(i, fim)); i = fim;
  }
  return { versao: impressao(texto), partes };
}
// impressão digital curta, só para saber se o conteúdo mudou (não é segurança)
export function impressao(texto) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  return `${texto.length.toString(36)}-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

// ---------- cenas na conta ----------
// falhas: { id: src } das imagens que não subiram. A cena leva a imagem dentro, como antes, se couber;
// senão vai só com o id, e "faltam" diz quais ainda precisam subir. A conta nunca perde a cópia sem aviso.
export function cenasParaConta(cenas, falhas, resto, limite) {
  let espaco = limite - resto - JSON.stringify(cenas).length;
  const faltam = new Set();
  const lista = cenas.map(c => {
    const id = Object.keys(falhas).find(k => c.cfg?.fundo === '@img:' + k);
    if (!id) return c;
    if (falhas[id].length > espaco) { faltam.add(id); return c; }
    espaco -= falhas[id].length;
    return { ...c, cfg: { ...c.cfg, fundo: falhas[id] } };
  });
  return { cenas: lista, faltam: [...faltam] };
}
