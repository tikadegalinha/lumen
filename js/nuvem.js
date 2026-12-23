// Lumen: conta e mesas online (Firebase).
// Sem configuração ou sem internet, o Lumen segue funcionando só no aparelho.
//
// Firestore:
//   users/{uid}                      { nome }
//   users/{uid}/dados/principal      { j }  personagens, mestre, cenas, notas, pacotes importados
//   users/{uid}/mesas/{mid}          { nome, papel, em }
//   mesas/{mid}                      { nome, mestre, mestreNome, pacote, em }
//   mesas/{mid}/membros/{uid}        { nome, em }
//   mesas/{mid}/estado/mapa          { j }  mapa sem tokens e sem imagem de fundo enviada
//   mesas/{mid}/estado/fundo         { src }
//   mesas/{mid}/estado/combate       { j }
//   mesas/{mid}/tokens/{tid}         { j }
//   mesas/{mid}/fichas/{cid}         { uid, jogador, j }
//   mesas/{mid}/eventos/{id}         mensagens, rolagens e sinais
//   mesas/{mid}/privado/{id}         sussurros e entregas { de, para, ... }
import { estado, mudou, ouvir } from './store.js';

const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
const ouvintes = new Set();
export const NUVEM = { pronta: false, user: null, mesas: [], mesa: null, membros: [], fichas: [], eventos: [], privado: [], erro: null };
const avisar = (tipo) => ouvintes.forEach(f => f(tipo));
export function aoMudarNuvem(f) { ouvintes.add(f); }

let A, F, auth, db;
let unsubConta = [], unsubMesa = [];
const enviados = { mapa: '', fundo: null, combate: '', tokens: new Map(), fichas: new Map(), dados: '' };
let aplicandoRemoto = false;

export async function iniciarNuvem() {
  let cfg = null;
  try { cfg = (await import('./firebase-config.js')).default; } catch { /* sem arquivo de configuração */ }
  if (!cfg) { NUVEM.erro = 'sem-config'; avisar('nuvem'); return; }
  try {
    const [app, a, f] = await Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]);
    A = a; F = f;
    const fb = app.initializeApp(cfg);
    auth = A.getAuth(fb);
    if (cfg.emulador) { // só para testes no computador
      db = F.initializeFirestore(fb, {});
      A.connectAuthEmulator(auth, `http://${cfg.emulador}:9099`, { disableWarnings: true });
      F.connectFirestoreEmulator(db, cfg.emulador, 8080);
    } else {
      try { db = F.initializeFirestore(fb, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); } catch { db = F.getFirestore(fb); }
    }
  } catch (e) { console.warn('[nuvem] indisponível', e); NUVEM.erro = 'offline'; avisar('nuvem'); return; }

  A.onAuthStateChanged(auth, (u) => {
    unsubConta.forEach(f => f()); unsubConta = [];
    sairDaMesaLocal();
    NUVEM.user = u ? { uid: u.uid, nome: u.displayName || (u.email || '').split('@')[0] || 'Jogador', email: u.email } : null;
    NUVEM.mesas = [];
    if (u) { ouvirConta(u.uid); if (!estado.jogador) { estado.jogador = NUVEM.user.nome; mudou('jogador'); } }
    NUVEM.pronta = true;
    avisar('conta');
    const pend = new URLSearchParams(location.search).get('mesa');
    if (u && pend && /^[A-Z0-9]{6}$/i.test(pend)) { history.replaceState(null, '', location.pathname); entrarMesa(pend.toUpperCase()).catch(e => avisar('erro:' + e.message)); }
  });

  // mudanças locais vão para a nuvem
  ouvir((ev) => {
    if (aplicandoRemoto || !NUVEM.user) return;
    if (['personagens', 'mestre', 'cenas', 'notas', 'pacote'].includes(ev.tipo)) agendar('dados', salvarDados, 1500);
    if (!NUVEM.mesa) return;
    if (ev.tipo === 'mesa') agendar('mapa', enviarMapa, 250);
    if (ev.tipo === 'combate') agendar('combate', enviarCombate, 250);
    if (ev.tipo === 'personagens') agendar('fichas', enviarFichas, 600);
  });
}

const timers = {};
function agendar(k, f, ms) {
  clearTimeout(timers[k]);
  timers[k] = setTimeout(() => f().catch(e => {
    console.warn('[nuvem]', k, e);
    if (/exceed|too large|maximum/i.test(e?.message || '')) avisar('erro:A imagem é grande demais para a mesa online. Use uma menor ou um mapa pronto.');
    else erro(e);
  }), ms);
}
const uid = () => NUVEM.user?.uid;
export const souMestre = () => !NUVEM.mesa || NUVEM.mesa.mestre === uid();

// ---------- conta ----------
export const entrarGoogle = () => A.signInWithPopup(auth, new A.GoogleAuthProvider());
export const entrarEmail = (e, s) => A.signInWithEmailAndPassword(auth, e, s);
export async function criarConta(e, s, nome) {
  const r = await A.createUserWithEmailAndPassword(auth, e, s);
  await A.updateProfile(r.user, { displayName: nome });
  if (NUVEM.user) NUVEM.user.nome = nome;
  if (!estado.jogador || estado.jogador === e.split('@')[0]) { estado.jogador = nome; mudou('jogador'); }
  avisar('conta');
}
export const esqueciSenha = (e) => A.sendPasswordResetEmail(auth, e);
export async function sair() { await salvarDados().catch(() => {}); await A.signOut(auth); }

function ouvirConta(u) {
  // dados pessoais (personagens, bestiário, cenas, notas, pacotes)
  unsubConta.push(F.onSnapshot(F.doc(db, 'users', u, 'dados', 'principal'), (s) => {
    if (!s.exists()) { if (!s.metadata.fromCache) avisar('conta-nova'); salvarDados(); return; }
    if (s.metadata.hasPendingWrites) return;
    const j = s.data().j;
    if (j === enviados.dados) return;
    try {
      const d = JSON.parse(j);
      aplicandoRemoto = true;
      // junta os personagens: os da nuvem mais os que só existem neste aparelho
      const nuvem = new Map((d.personagens || []).map(p => [p.id, p]));
      for (const p of estado.personagens) if (!nuvem.has(p.id) && (!p.mesa || p.dono === u)) nuvem.set(p.id, p);
      estado.personagens = [...nuvem.values()].filter(p => !p.dono || p.dono === u);
      if (d.mestre) estado.mestre = d.mestre;
      if (d.cenas) estado.cenas = d.cenas;
      if (typeof d.notas === 'string') estado.notas = d.notas;
      if (Array.isArray(d.pacotesImportados)) estado.pacotesImportados = d.pacotesImportados;
      enviados.dados = j;
      ['personagens', 'mestre', 'cenas', 'pacote'].forEach(mudou);
      avisar('conta-antiga');
    } finally { aplicandoRemoto = false; }
  }, erro));
  unsubConta.push(F.onSnapshot(F.collection(db, 'users', u, 'mesas'), (s) => {
    NUVEM.mesas = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.em || 0) - (a.em || 0));
    avisar('mesas');
  }, erro));
}
async function salvarDados() {
  if (!uid()) return;
  const meus = estado.personagens.filter(p => !p.demo && (!p.dono || p.dono === uid())).map(p => ({ ...p, dono: uid() }));
  const j = JSON.stringify({ personagens: meus, mestre: estado.mestre, cenas: estado.cenas, notas: estado.notas, pacotesImportados: estado.pacotesImportados });
  if (j === enviados.dados) return;
  enviados.dados = j;
  if (j.length > 900000) { avisar('erro:Seus dados passaram do limite da nuvem. Use imagens menores nos retratos e cenas.'); return; }
  await F.setDoc(F.doc(db, 'users', uid(), 'dados', 'principal'), { j, em: Date.now() });
}
function erro(e) { console.warn('[nuvem]', e?.code || e); if (e?.code === 'permission-denied') avisar('erro:O servidor recusou o acesso. Confira se você está na mesa.'); }

// ---------- mesas ----------
const codigo = () => { const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = new Uint32Array(6); crypto.getRandomValues(r); return [...r].map(x => L[x % L.length]).join(''); };

export async function criarMesa(nome, pacote) {
  let id;
  for (let i = 0; i < 6; i++) { id = codigo(); if (!(await F.getDoc(F.doc(db, 'mesas', id))).exists()) break; }
  const em = Date.now();
  await F.setDoc(F.doc(db, 'mesas', id), { nome, mestre: uid(), mestreNome: NUVEM.user.nome, pacote, em });
  await F.setDoc(F.doc(db, 'mesas', id, 'membros', uid()), { nome: NUVEM.user.nome, em });
  await F.setDoc(F.doc(db, 'users', uid(), 'mesas', id), { nome, papel: 'mestre', em });
  // a mesa começa com o mapa atual deste aparelho
  await abrirMesa(id, true);
  return id;
}
export async function entrarMesa(id) {
  id = id.trim().toUpperCase();
  const s = await F.getDoc(F.doc(db, 'mesas', id));
  if (!s.exists()) throw new Error('Não existe mesa com o código ' + id);
  const m = s.data(), em = Date.now();
  await F.setDoc(F.doc(db, 'mesas', id, 'membros', uid()), { nome: NUVEM.user.nome, em });
  await F.setDoc(F.doc(db, 'users', uid(), 'mesas', id), { nome: m.nome, papel: m.mestre === uid() ? 'mestre' : 'jogador', em });
  await abrirMesa(id);
}
export async function sairDaMesa(apagarDaLista) {
  const id = NUVEM.mesa?.id;
  sairDaMesaLocal();
  if (apagarDaLista && id) {
    await F.deleteDoc(F.doc(db, 'mesas', id, 'membros', uid())).catch(() => {});
    await F.deleteDoc(F.doc(db, 'users', uid(), 'mesas', id)).catch(() => {});
  }
  avisar('mesa');
}

export async function esquecerMesa(id) {
  if (NUVEM.mesa?.id === id) sairDaMesaLocal();
  await F.deleteDoc(F.doc(db, 'mesas', id, 'membros', uid())).catch(() => {});
  await F.deleteDoc(F.doc(db, 'users', uid(), 'mesas', id));
  avisar('mesa');
}

let localGuardado = null;
let mapaPronto = false; // o jogador só manda tokens depois de receber o mapa da mesa
function sairDaMesaLocal() {
  unsubMesa.forEach(f => f()); unsubMesa = [];
  if (NUVEM.mesa && localGuardado) {
    aplicandoRemoto = true;
    Object.assign(estado, localGuardado);
    estado.personagens = estado.personagens.filter(p => !p.dono || p.dono === uid());
    ['mesa', 'combate', 'chat', 'personagens'].forEach(mudou);
    aplicandoRemoto = false;
  }
  localGuardado = null;
  mapaPronto = false;
  NUVEM.mesa = null; NUVEM.membros = []; NUVEM.fichas = []; NUVEM.eventos = []; NUVEM.privado = [];
  enviados.mapa = ''; enviados.fundo = null; enviados.combate = ''; enviados.tokens.clear(); enviados.fichas.clear();
}

async function abrirMesa(id, levarMapaAtual = false) {
  sairDaMesaLocal();
  const s = await F.getDoc(F.doc(db, 'mesas', id));
  if (!s.exists()) throw new Error('Essa mesa não existe mais.');
  avisar('vai-abrir-mesa');
  NUVEM.mesa = { id, ...s.data() };
  localGuardado = { mesa: estado.mesa, combate: estado.combate, chat: estado.chat };
  if (NUVEM.mesa.pacote) { estado.pacoteAtivo = NUVEM.mesa.pacote; mudou('pacote'); }
  if (levarMapaAtual) { mapaPronto = true; await enviarMapa(true); await enviarCombate(); }
  else { estado.combate = { ativo: false, rodada: 1, vez: 0, parts: [] }; }
  estado.chat = [];
  const m = (n, ...p) => F.doc(db, 'mesas', id, ...p);
  unsubMesa.push(F.onSnapshot(F.doc(db, 'mesas', id), (d) => { if (d.exists()) { NUVEM.mesa = { id, ...d.data() }; avisar('mesa'); } }, erro));
  unsubMesa.push(F.onSnapshot(F.collection(db, 'mesas', id, 'membros'), (q) => { NUVEM.membros = q.docs.map(d => ({ uid: d.id, ...d.data() })); avisar('membros'); }, erro));

  // mapa (configuração + fundo + tokens)
  let cfg = null, fundo = '', toks = new Map();
  const montar = () => {
    if (!cfg) return;
    aplicandoRemoto = true;
    estado.mesa = { ...cfg, fundo: cfg.fundo === '@nuvem' ? fundo : cfg.fundo, tokens: [...toks.values()] };
    mudou('mesa');
    aplicandoRemoto = false;
  };
  unsubMesa.push(F.onSnapshot(m(0, 'estado', 'mapa'), (d) => { if (!d.exists()) return; cfg = JSON.parse(d.data().j); if (d.metadata.hasPendingWrites) return; enviados.mapa = d.data().j; mapaPronto = true; montar(); }, erro));
  unsubMesa.push(F.onSnapshot(m(0, 'estado', 'fundo'), (d) => { fundo = d.exists() ? d.data().src : ''; montar(); }, erro));
  unsubMesa.push(F.onSnapshot(F.collection(db, 'mesas', id, 'tokens'), (q) => {
    // as mudanças deste aparelho também entram na lista, mas não redesenham (o mapa local já está certo)
    let deFora = false;
    for (const ch of q.docChanges()) {
      const local = ch.doc.metadata.hasPendingWrites;
      if (!local) deFora = true;
      if (ch.type === 'removed') { toks.delete(ch.doc.id); if (!local) enviados.tokens.delete(ch.doc.id); continue; }
      const j = ch.doc.data().j; if (!local) enviados.tokens.set(ch.doc.id, j); toks.set(ch.doc.id, JSON.parse(j));
    }
    if (deFora) montar();
  }, erro));
  unsubMesa.push(F.onSnapshot(m(0, 'estado', 'combate'), (d) => {
    if (!d.exists() || d.metadata.hasPendingWrites) return;
    enviados.combate = d.data().j;
    aplicandoRemoto = true; estado.combate = JSON.parse(d.data().j); mudou('combate'); aplicandoRemoto = false;
  }, erro));
  // fichas de todos na mesa
  unsubMesa.push(F.onSnapshot(F.collection(db, 'mesas', id, 'fichas'), (q) => {
    let mexeu = false;
    for (const ch of q.docChanges()) {
      if (ch.doc.metadata.hasPendingWrites) continue;
      const cid = ch.doc.id;
      if (ch.type === 'removed') { estado.personagens = estado.personagens.filter(p => !(p.id === cid && p.dono !== uid())); enviados.fichas.delete(cid); mexeu = true; continue; }
      const d = ch.doc.data(); enviados.fichas.set(cid, d.j);
      const p = { ...JSON.parse(d.j), dono: d.uid, jogador: d.jogador, mesa: id };
      const i = estado.personagens.findIndex(x => x.id === cid);
      if (i >= 0) estado.personagens[i] = { ...estado.personagens[i], ...p }; else estado.personagens.push(p);
      mexeu = true;
    }
    if (mexeu) { aplicandoRemoto = true; mudou('personagens'); aplicandoRemoto = false; if (souMestre()) {} else agendar('dados', salvarDados, 1500); }
  }, erro));
  // chat e eventos
  unsubMesa.push(F.onSnapshot(F.query(F.collection(db, 'mesas', id, 'eventos'), F.orderBy('hora', 'desc'), F.limit(150)), (q) => {
    const novos = q.docChanges().filter(c => c.type === 'added' && !c.doc.metadata.hasPendingWrites).map(c => c.doc.data());
    NUVEM.eventos = q.docs.map(d => ({ id: d.id, ...d.data() })).reverse();
    juntarChat();
    novos.filter(e => e.tipo === 'sinal' && e.uid !== uid() && Date.now() - e.hora < 20000).forEach(e => avisar({ sinal: e }));
  }, erro));
  // sussurros e entregas (só quem mandou e quem recebeu)
  const pv = { a: [], b: [] };
  const pvSnap = (k) => (q) => {
    const chegaram = q.docChanges().filter(c => c.type === 'added' && !c.doc.metadata.hasPendingWrites).map(c => c.doc.data());
    pv[k] = q.docs.map(d => ({ id: d.id, ...d.data() }));
    const mapa = new Map(); [...pv.a, ...pv.b].forEach(x => mapa.set(x.id, x));
    NUVEM.privado = [...mapa.values()];
    juntarChat();
    chegaram.filter(x => x.para === uid() && x.de !== uid() && x.tipo === 'entrega').forEach(x => avisar({ entrega: x }));
  };
  unsubMesa.push(F.onSnapshot(F.query(F.collection(db, 'mesas', id, 'privado'), F.where('para', '==', uid())), pvSnap('a'), erro));
  unsubMesa.push(F.onSnapshot(F.query(F.collection(db, 'mesas', id, 'privado'), F.where('de', '==', uid())), pvSnap('b'), erro));

  // som da mesa: só o mestre escreve. O que vem da memória do aparelho é velho e não toca.
  let somVelho = true;
  unsubMesa.push(F.onSnapshot(F.doc(db, 'mesas', id, 'estado', 'som'), { includeMetadataChanges: true }, (d) => {
    if (d.metadata.fromCache) { somVelho = true; return; }
    if (d.metadata.hasPendingWrites) return;
    const antigo = somVelho; somVelho = false;
    avisar({ som: d.exists() ? JSON.parse(d.data().j) : null, antigo });
  }, erro));

  await enviarFichas(true);
  avisar('mesa');
}

function juntarChat() {
  aplicandoRemoto = true;
  estado.chat = [...NUVEM.eventos.filter(e => e.tipo !== 'sinal'), ...NUVEM.privado.map(p => ({ ...p, privado: true }))].sort((a, b) => (a.hora || 0) - (b.hora || 0)).slice(-200);
  mudou('chat');
  aplicandoRemoto = false;
}

// ---------- envio ----------
async function enviarMapa(forcar = false) {
  const mid = NUVEM.mesa?.id; if (!mid || !mapaPronto) return;
  const { tokens, ...cfg } = estado.mesa;
  // imagem enviada (data URL) vai num documento separado
  const src = cfg.fundo?.startsWith('data:') ? cfg.fundo : '';
  if (src) cfg.fundo = '@nuvem';
  if (souMestre() && (forcar === true || src !== enviados.fundo)) { enviados.fundo = src; await F.setDoc(F.doc(db, 'mesas', mid, 'estado', 'fundo'), { src }); }
  const j = JSON.stringify(cfg);
  if (souMestre() && (forcar === true || j !== enviados.mapa)) { enviados.mapa = j; await F.setDoc(F.doc(db, 'mesas', mid, 'estado', 'mapa'), { j, em: Date.now() }); }
  // tokens: um documento por token, para que cada jogador mexa só no seu
  const ids = new Set();
  const lote = [];
  for (const t of tokens) {
    ids.add(t.id);
    const tj = JSON.stringify(t);
    if (enviados.tokens.get(t.id) === tj) continue;
    if (!souMestre() && !podeMexer(t)) continue;
    enviados.tokens.set(t.id, tj);
    lote.push(F.setDoc(F.doc(db, 'mesas', mid, 'tokens', t.id), { j: tj, em: Date.now() }));
  }
  if (souMestre()) for (const id of [...enviados.tokens.keys()]) if (!ids.has(id)) { enviados.tokens.delete(id); lote.push(F.deleteDoc(F.doc(db, 'mesas', mid, 'tokens', id))); }
  await Promise.all(lote);
}
async function enviarCombate() {
  const mid = NUVEM.mesa?.id; if (!mid) return;
  const j = JSON.stringify(estado.combate);
  if (j === enviados.combate) return;
  enviados.combate = j;
  await F.setDoc(F.doc(db, 'mesas', mid, 'estado', 'combate'), { j, em: Date.now() });
}
async function enviarFichas(todas = false) {
  const mid = NUVEM.mesa?.id; if (!mid) return;
  const lote = [];
  for (const p of estado.personagens) {
    const meu = !p.dono || p.dono === uid();
    if (!meu && !souMestre()) continue;
    if (meu && !(p.mesas || []).includes(mid) && !todas) continue;
    if (meu && todas && !(p.mesas || []).includes(mid)) continue;
    const { dono, jogador, mesa, ...limpo } = p;
    const j = JSON.stringify(limpo);
    if (enviados.fichas.get(p.id) === j) continue;
    enviados.fichas.set(p.id, j);
    lote.push(F.setDoc(F.doc(db, 'mesas', mid, 'fichas', p.id), { uid: dono || uid(), jogador: jogador || NUVEM.user.nome, j }));
  }
  await Promise.all(lote);
}
export async function levarFicha(p, levar) {
  const mid = NUVEM.mesa?.id; if (!mid) return;
  p.mesas = levar ? [...new Set([...(p.mesas || []), mid])] : (p.mesas || []).filter(x => x !== mid);
  if (!levar) { enviados.fichas.delete(p.id); await F.deleteDoc(F.doc(db, 'mesas', mid, 'fichas', p.id)); }
  mudou('personagens');
  await enviarFichas();
}

// quem pode mexer num token: o mestre, o dono do token ou o dono do personagem ligado
export function podeMexer(t) {
  if (souMestre()) return true;
  if (t.dono === uid()) return true;
  const p = t.cid && estado.personagens.find(x => x.id === t.cid);
  return !!p && (!p.dono || p.dono === uid());
}

// ---------- chat, sinais, sussurros, entregas ----------
export function postarOnline(msg) {
  const mid = NUVEM.mesa?.id; if (!mid) return false;
  const base = { ...msg, hora: Date.now(), uid: uid() };
  F.addDoc(F.collection(db, 'mesas', mid, 'eventos'), JSON.parse(JSON.stringify(base))).catch(erro);
  return true;
}
export function sussurrar(paraUid, texto, extra = {}) {
  const mid = NUVEM.mesa?.id; if (!mid) return;
  const para = NUVEM.membros.find(m => m.uid === paraUid);
  return F.addDoc(F.collection(db, 'mesas', mid, 'privado'), JSON.parse(JSON.stringify({
    tipo: 'sussurro', texto, autor: estado.jogador || NUVEM.user.nome, paraNome: para?.nome || '?', de: uid(), para: paraUid, hora: Date.now(), ...extra,
  })));
}
export function entregar(paraUid, titulo, texto, img) {
  return sussurrar(paraUid, texto, { tipo: 'entrega', titulo, img: img || '' });
}
export function enviarSinal(x, y) { postarOnline({ tipo: 'sinal', x, y, autor: estado.jogador || NUVEM.user?.nome }); }

// mesas/{mid}/estado/som { j }: música, ambiente, volumes e os últimos efeitos (js/som.js)
export function enviarSom(som) {
  agendar('som', async () => {
    const mid = NUVEM.mesa?.id; if (!mid || !souMestre()) return;
    const em = Date.now();
    await F.setDoc(F.doc(db, 'mesas', mid, 'estado', 'som'), { j: JSON.stringify({ ...som, em }), em });
  }, 60);
}

export function linkConvite() { return `${location.origin}${location.pathname}?mesa=${NUVEM.mesa?.id}`; }
