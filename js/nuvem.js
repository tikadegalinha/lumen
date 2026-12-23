// Lumen: conta e mesas online (Firebase).
// Sem configuração ou sem internet, o Lumen segue funcionando só no aparelho.
//
// Firestore:
//   users/{uid}                      { nome }
//   users/{uid}/dados/principal      { j }  personagens, mestre, cenas, notas, pacotes importados
//   users/{uid}/dados/img_{id}       { src }  imagem de fundo de uma cena guardada
//   users/{uid}/mesas/{mid}          { nome, papel, em }
//   mesas/{mid}                      { nome, mestre, mestreNome, pacote, pacoteV, pacoteN, em }
//   mesas/{mid}/pacote/{n}           { v, j }  partes do pacote importado pelo mestre (pacoteV vazio = pacote embutido)
//   mesas/{mid}/membros/{uid}        { nome, em }
//   mesas/{mid}/estado/mapa          { j }  mapa sem tokens, sem armadilhas escondidas e sem imagem de fundo enviada
//   mesas/{mid}/estado/fundo         { src }
//   mesas/{mid}/estado/combate       { j }  quem está escondido vai sem nome
//   mesas/{mid}/tokens/{tid}         { j, donos }  tokens que todos podem ver
//   mesas/{mid}/ocultos/{tid}        { j, donos }  tokens escondidos (só o mestre lê)
//   mesas/{mid}/segredos/mapa        { j }  armadilhas escondidas (só o mestre lê)
//   mesas/{mid}/segredos/combate     { j }  quem são os escondidos do combate (só o mestre lê)
//   mesas/{mid}/danos/{id}           { uid, tid, valor, hora, secreta? }  dano pedido por um jogador; o mestre aplica e apaga
//   mesas/{mid}/fichas/{cid}         { uid, jogador, j }
//   mesas/{mid}/eventos/{id}         mensagens, rolagens e sinais
//   mesas/{mid}/privado/{id}         sussurros, entregas e rolagens secretas { de, para, ... }
import { estado, mudou, ouvir } from './store.js';
import { validarPacote } from './pack.js';
import { lerImagem, gravarImagem, apagarImagem, imagensDasCenas, separarImagens, lixoVencido } from './imagens.js';
import { separarDesenhos, juntarDesenhos, separarCombate, juntarCombate, donosDoToken, juntarApagados, juntarPersonagens, cenasParaConta, dividirPacote, MAX_PARTES, NOME_ESCONDIDO } from './sincronia.js';

const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
const ouvintes = new Set();
export const NUVEM = { pronta: false, user: null, mesas: [], mesa: null, membros: [], fichas: [], eventos: [], privado: [], pacote: null, erro: null };
const avisar = (tipo) => ouvintes.forEach(f => f(tipo));
export function aoMudarNuvem(f) { ouvintes.add(f); }

let A, F, auth, db;
let unsubConta = [], unsubMesa = [];
const enviados = { mapa: '', fundo: null, combate: '', segMapa: '', segCombate: '', tokens: new Map(), ocultos: new Map(), fichas: new Map(), dados: '' };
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
    contaPronta = false; enviados.dados = ''; imagensNaConta = new Set();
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
    if (ev.tipo === 'pacote' && souMestre()) agendar('pacote', enviarPacote, 400);
    if (ev.tipo === 'combate') agendar('combate', enviarCombate, 250);
    if (ev.tipo === 'personagens') agendar('fichas', enviarFichas, 600);
  });
}

const timers = {};
function agendar(k, f, ms) {
  clearTimeout(timers[k]);
  timers[k] = setTimeout(() => { timers[k] = null; enviar(k, f); }, ms);
}
function enviar(k, f) {
  return f().catch(e => {
    console.warn('[nuvem]', k, e);
    if (/exceed|too large|maximum/i.test(e?.message || '')) avisar('erro:A imagem é grande demais para a mesa online. Use uma menor ou um mapa pronto.');
    else erro(e);
  });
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

let contaPronta = false; // só grava na conta depois de ler o que já está lá
function ouvirConta(u) {
  // dados pessoais (personagens, bestiário, cenas, notas, pacotes)
  unsubConta.push(F.onSnapshot(F.doc(db, 'users', u, 'dados', 'principal'), { includeMetadataChanges: true }, (s) => {
    // sem internet, "não existe" pode ser só "ainda não baixei"
    if (!s.exists() && s.metadata.fromCache) return;
    if (!s.exists()) { if (!contaPronta) avisar('conta-nova'); contaPronta = true; salvarDados().catch(erro); return; }
    if (s.metadata.hasPendingWrites) return;
    contaPronta = true;
    const j = s.data().j;
    if (j === enviados.dados) return;
    let falta = false;
    try {
      const d = JSON.parse(j);
      aplicandoRemoto = true;
      // junta os personagens: os da nuvem mais os que só existem neste aparelho, menos os que foram apagados
      const deOutros = NUVEM.mesa ? estado.personagens.filter(p => p.dono && p.dono !== u) : [];
      const apagados = juntarApagados(d.apagados, estado.apagados);
      const junto = juntarPersonagens(estado.personagens, d.personagens, apagados, u);
      falta = junto.falta || Object.keys(apagados).some(id => !d.apagados?.[id]);
      estado.apagados = apagados;
      estado.personagens = [...junto.personagens, ...deOutros];
      // a mesa abriu antes de a conta avisar que o personagem foi apagado: tira a ficha de lá também
      if (NUVEM.mesa) for (const id of Object.keys(apagados)) if (enviados.fichas.delete(id)) F.deleteDoc(F.doc(db, 'mesas', NUVEM.mesa.id, 'fichas', id)).catch(erro);
      if (d.mestre) estado.mestre = d.mestre;
      if (d.cenas) { estado.cenas = d.cenas; imagensNaConta = imagensDasCenas(d.cenas); for (const id of d.faltam || []) imagensNaConta.delete(id); }
      if (d.lixo) estado.lixo = { ...d.lixo, ...estado.lixo };
      if (typeof d.notas === 'string') estado.notas = d.notas;
      if (Array.isArray(d.pacotesImportados)) estado.pacotesImportados = d.pacotesImportados;
      enviados.dados = j;
      ['personagens', 'mestre', 'cenas', 'pacote'].forEach(mudou);
      avisar('conta-antiga');
    } finally { aplicandoRemoto = false; }
    if (falta) agendar('dados', salvarDados, 1500);
    arrumarCenas().catch(erro);
  }, erro));
  unsubConta.push(F.onSnapshot(F.collection(db, 'users', u, 'mesas'), (s) => {
    NUVEM.mesas = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.em || 0) - (a.em || 0));
    avisar('mesas');
  }, erro));
}

// ---------- imagens das cenas ----------
const LIMITE_CONTA = 900000;
let imagensNaConta = new Set(); // as que o servidor já confirmou
const docImagem = (id) => F.doc(db, 'users', uid(), 'dados', 'img_' + id);
export async function baixarImagem(id) {
  if (!uid()) return null;
  const s = await F.getDoc(docImagem(id)).catch(() => null), src = s?.exists() ? s.data().src : null;
  if (src) await gravarImagem(id, src).catch(() => {});
  return src;
}
// Cenas no formato antigo chegam com a imagem dentro; as novas, só com o id. Deixa tudo pronto para usar sem internet.
async function arrumarCenas() {
  const cenas = estado.cenas;
  if (await separarImagens(cenas) && estado.cenas === cenas) mudou('cenas');
  for (const id of imagensDasCenas(cenas)) if (estado.cenas === cenas && !(await lerImagem(id))) await baixarImagem(id);
}

// A imagem só conta como guardada depois que o servidor confirma. Quem salvar enquanto ela sobe espera junto.
const subindo = new Map();
function subirImagem(id, src) {
  if (!subindo.has(id)) subindo.set(id, F.setDoc(docImagem(id), { src }).then(() => { imagensNaConta.add(id); }).finally(() => subindo.delete(id)));
  return subindo.get(id);
}
async function salvarDados() {
  if (!uid() || !contaPronta) return;
  // as cenas só são gravadas apontando para uma imagem depois que ela está na conta
  const dono = uid(), falhas = {};
  await Promise.all([...imagensDasCenas(estado.cenas)].map(async (id) => {
    if (imagensNaConta.has(id)) return;
    const src = await lerImagem(id);
    if (!src || uid() !== dono) return;
    try { await subirImagem(id, src); } catch (e) { console.warn('[nuvem] imagem', e?.code || e); falhas[id] = src; }
  }));
  if (uid() !== dono || !contaPronta) return; // trocou de conta enquanto subia
  const vencidas = lixoVencido(estado);
  const meus = estado.personagens.filter(p => !p.demo && (!p.dono || p.dono === dono)).map(p => ({ ...p, dono }));
  const resto = { personagens: meus, mestre: estado.mestre, notas: estado.notas, pacotesImportados: estado.pacotesImportados, apagados: estado.apagados || {}, lixo: estado.lixo || {} };
  // cena nova, ainda sem subir, pode ter entrado durante a espera: também conta como faltando
  const { cenas, faltam } = cenasParaConta(estado.cenas, falhas, JSON.stringify(resto).length + 200, LIMITE_CONTA);
  for (const id of imagensDasCenas(cenas)) if (!imagensNaConta.has(id) && !faltam.includes(id)) faltam.push(id);
  const j = JSON.stringify({ ...resto, cenas, ...(faltam.length ? { faltam } : {}) });
  if (j === enviados.dados) return;
  enviados.dados = j;
  if (j.length > LIMITE_CONTA) { avisar('erro:Seus dados passaram do limite da nuvem. Use imagens menores nos retratos e cenas.'); return; }
  await F.setDoc(F.doc(db, 'users', dono, 'dados', 'principal'), { j, em: Date.now() });
  for (const id of vencidas) {
    if (uid() !== dono) return;
    imagensNaConta.delete(id); delete estado.lixo?.[id];
    await Promise.all([F.deleteDoc(docImagem(id)), apagarImagem(id)]);
  }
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

// Antes de recarregar a página: termina de enviar o que falta e devolve o mapa deste aparelho ao lugar.
// Devolve o código da mesa aberta, para voltar a ela.
export async function pausarMesa() {
  if (!NUVEM.user) return null;
  const pausa = (ms) => new Promise(ok => setTimeout(ok, ms));
  await pausa(1700); // o maior atraso de agendar() é 1500
  await Promise.race([F.waitForPendingWrites(db).catch(() => {}), pausa(5000)]);
  const id = NUVEM.mesa?.id || null;
  sairDaMesaLocal();
  return id;
}

export async function esquecerMesa(id) {
  if (NUVEM.mesa?.id === id) sairDaMesaLocal();
  await F.deleteDoc(F.doc(db, 'mesas', id, 'membros', uid())).catch(() => {});
  await F.deleteDoc(F.doc(db, 'users', uid(), 'mesas', id));
  avisar('mesa');
}

let localGuardado = null;
// Só mandamos mapa, tokens e combate depois de receber tudo o que já está na mesa.
// Senão um aparelho que ainda está carregando apagaria o que não conhece.
let faltaChegar = new Set();
let lembrar = () => {};
// Quando chega algo da mesa e ainda há mudança daqui esperando a vez, ela vai antes.
// Senão o mapa seria redesenhado sem o que a pessoa acabou de fazer. Devolve o que foi mandado.
let recemMandados = new Set();
function mandarPendente() {
  recemMandados = new Set();
  if (timers.mapa && mapaPronto()) { clearTimeout(timers.mapa); timers.mapa = null; enviar('mapa', enviarMapa); }
  return recemMandados;
}
const mapaPronto = () => NUVEM.mesa && !faltaChegar.size;
let semSegredos = false; // as regras publicadas no Firebase ainda são as antigas
let montarMesa = () => {}, montarCombate = () => {};
function sairDaMesaLocal() {
  unsubMesa.forEach(f => f()); unsubMesa = [];
  if (NUVEM.mesa && localGuardado) {
    aplicandoRemoto = true;
    Object.assign(estado, localGuardado);
    estado.personagens = estado.personagens.filter(p => !p.dono || p.dono === uid());
    ['mesa', 'combate', 'chat', 'personagens'].forEach(mudou);
    aplicandoRemoto = false;
  }
  const tinhaPacote = !!NUVEM.pacote;
  localGuardado = null;
  faltaChegar = new Set(); lembrar = () => {}; semSegredos = false; NUVEM.pacote = null; pacoteLido = '';
  montarMesa = () => {}; montarCombate = () => {};
  for (const k of ['mapa', 'combate', 'fichas', 'pacote']) { clearTimeout(timers[k]); timers[k] = null; }
  danos = [];
  NUVEM.mesa = null; NUVEM.membros = []; NUVEM.fichas = []; NUVEM.eventos = []; NUVEM.privado = [];
  enviados.mapa = ''; enviados.fundo = null; enviados.combate = ''; enviados.segMapa = ''; enviados.segCombate = ''; enviados.tokens.clear(); enviados.ocultos.clear(); enviados.fichas.clear();
  if (tinhaPacote) { aplicandoRemoto = true; mudou('pacote'); aplicandoRemoto = false; }
}

async function abrirMesa(id, levarMapaAtual = false) {
  sairDaMesaLocal();
  const s = await F.getDoc(F.doc(db, 'mesas', id));
  if (!s.exists()) throw new Error('Essa mesa não existe mais.');
  avisar('vai-abrir-mesa');
  NUVEM.mesa = { id, ...s.data() };
  localGuardado = { mesa: estado.mesa, combate: estado.combate, chat: estado.chat };
  const mestre = souMestre();
  if (mestre) {
    // as regras são publicadas à mão no Firebase: se ainda forem as antigas, a mesa funciona como antes e o mestre é avisado
    try { await F.getDoc(F.doc(db, 'mesas', id, 'segredos', 'mapa')); }
    catch (e) { if (e?.code === 'permission-denied') { semSegredos = true; avisar('erro:Publique as regras novas do Firestore (firestore.rules): até lá, quem entende de programação consegue ver o que está escondido.'); } }
  }
  await receberPacote();
  if (levarMapaAtual) { await enviarPacote(); await enviarMapa(true); await enviarCombate(); }
  if (NUVEM.mesa?.id !== id) return; // saiu enquanto abria
  faltaChegar = new Set(['mapa', 'fundo', 'tokens', 'combate', 'fichas', ...(mestre && !semSegredos ? ['ocultos', 'segMapa', 'segCombate'] : [])]);
  if (!levarMapaAtual) { estado.combate = { ativo: false, rodada: 1, vez: 0, parts: [] }; }
  estado.chat = [];
  const m = (n, ...p) => F.doc(db, 'mesas', id, ...p);
  unsubMesa.push(F.onSnapshot(F.doc(db, 'mesas', id), (d) => { if (d.exists()) { NUVEM.mesa = { id, ...d.data() }; avisar('mesa'); receberPacote().catch(erro); } }, erro));
  unsubMesa.push(F.onSnapshot(F.collection(db, 'mesas', id, 'membros'), (q) => { NUVEM.membros = q.docs.map(d => ({ uid: d.id, ...d.data() })); avisar('membros'); }, erro));

  // quando a última parte chega, monta tudo. O mestre também regrava o que estiver no formato antigo
  // (tokens sem dono, segredos no lugar que todos leem).
  const chegou = (k) => {
    if (!faltaChegar.delete(k) || faltaChegar.size) return;
    montarMesa(); montarCombate();
    if (mestre) { agendar('mapa', enviarMapa, 250); agendar('combate', enviarCombate, 250); aplicarDanos(); }
  };

  // mapa (configuração + fundo + tokens)
  let cfg = null, fundo = '', segDes = [];
  const toks = new Map(), ocultos = new Map();
  // o que este aparelho acabou de mandar já conta como o que está na mesa
  lembrar = (onde, o, valor) => {
    if (onde === 'tokens' || onde === 'ocultos') { const l = onde === 'tokens' ? toks : ocultos; if (valor) l.set(o, JSON.parse(valor)); else l.delete(o); }
    else if (onde === 'mapa') cfg = JSON.parse(valor);
    else if (onde === 'fundo') fundo = valor;
    else if (onde === 'segredos') segDes = JSON.parse(valor);
  };
  montarMesa = () => {
    if (!cfg || !mapaPronto()) return;
    aplicandoRemoto = true;
    // um token não fica nos dois lugares: se ficar por um instante, vale o escondido
    const tokens = [...[...toks].filter(([tid]) => !ocultos.has(tid)).map(([, t]) => t), ...ocultos.values()];
    estado.mesa = { ...cfg, des: juntarDesenhos(cfg.des, segDes), fundo: cfg.fundo === '@nuvem' ? fundo : cfg.fundo, tokens };
    mudou('mesa');
    aplicandoRemoto = false;
  };
  unsubMesa.push(F.onSnapshot(m(0, 'estado', 'mapa'), (d) => {
    const agora = mandarPendente();
    if (d.exists() && !agora.has('mapa')) { cfg = JSON.parse(d.data().j); if (!d.metadata.hasPendingWrites) { enviados.mapa = d.data().j; montarMesa(); } }
    if (d.exists() || mestre) chegou('mapa');
  }, erro));
  unsubMesa.push(F.onSnapshot(m(0, 'estado', 'fundo'), (d) => { if (!mandarPendente().has('fundo')) { fundo = d.exists() ? d.data().src : ''; if (!d.metadata.hasPendingWrites) { enviados.fundo = fundo; montarMesa(); } } chegou('fundo'); }, erro));
  const ouvirTokens = (colecao, lista, mandados) => unsubMesa.push(F.onSnapshot(F.collection(db, 'mesas', id, colecao), (q) => {
    // as mudanças deste aparelho também entram na lista, mas não redesenham (o mapa local já está certo)
    const agora = mandarPendente();
    let deFora = false;
    for (const ch of q.docChanges()) {
      if (agora.has(ch.doc.id)) { deFora = true; continue; } // acabou de mudar aqui: vale o daqui
      if (ch.type === 'removed') {
        // o que este aparelho tirou já saiu de "mandados"; se ainda está lá, foi outra pessoa
        if (mandados.delete(ch.doc.id)) deFora = true;
        lista.delete(ch.doc.id); continue;
      }
      const local = ch.doc.metadata.hasPendingWrites;
      if (!local) deFora = true;
      const { j, donos } = ch.doc.data();
      if (!local) mandados.set(ch.doc.id, marcaToken(j, donos));
      lista.set(ch.doc.id, JSON.parse(j));
    }
    if (deFora) montarMesa();
    chegou(colecao);
  }, erro));
  ouvirTokens('tokens', toks, enviados.tokens);

  let combate = null, segCombate = {};
  montarCombate = () => {
    if (!combate || !mapaPronto()) return;
    aplicandoRemoto = true; estado.combate = juntarCombate(combate, segCombate); avisar('combate'); mudou('combate'); aplicandoRemoto = false;
  };
  unsubMesa.push(F.onSnapshot(m(0, 'estado', 'combate'), (d) => {
    if (d.exists()) { combate = JSON.parse(d.data().j); if (!d.metadata.hasPendingWrites) { enviados.combate = d.data().j; montarCombate(); } }
    chegou('combate');
  }, erro));

  if (mestre && !semSegredos) {
    ouvirTokens('ocultos', ocultos, enviados.ocultos);
    // sem internet, "não existe" pode ser só "ainda não baixei": espera a resposta do servidor
    const ouvirSegredo = (nome, chave, guardar) => unsubMesa.push(F.onSnapshot(m(0, 'segredos', nome), { includeMetadataChanges: true }, (d) => {
      if (!d.exists() && d.metadata.fromCache) return;
      if (d.exists()) {
        const j = d.data().j;
        guardar(JSON.parse(j));
        if (!d.metadata.hasPendingWrites && j !== enviados[chave]) { enviados[chave] = j; (chave === 'segMapa' ? montarMesa : montarCombate)(); }
      }
      chegou(chave);
    }, erro));
    ouvirSegredo('mapa', 'segMapa', (x) => { segDes = x; });
    ouvirSegredo('combate', 'segCombate', (x) => { segCombate = x; });
  }
  // dano que os jogadores causaram, na ordem em que aconteceu
  if (mestre && !semSegredos) unsubMesa.push(F.onSnapshot(F.query(F.collection(db, 'mesas', id, 'danos'), F.orderBy('hora')), (q) => {
    for (const ch of q.docChanges()) if (ch.type === 'added') danos.push({ id: ch.doc.id, ...ch.doc.data() });
    aplicarDanos();
  }, (e) => {
    if (e?.code === 'permission-denied') avisar('erro:Publique as regras novas do Firestore (firestore.rules): até lá, o dano dos jogadores não chega a você.');
    else erro(e);
  }));
  // fichas de todos na mesa
  unsubMesa.push(F.onSnapshot(F.collection(db, 'mesas', id, 'fichas'), (q) => {
    let mexeu = false;
    for (const ch of q.docChanges()) {
      if (ch.doc.metadata.hasPendingWrites) continue;
      const cid = ch.doc.id;
      const local = estado.personagens.find(x => x.id === cid), minha = local && (!local.dono || local.dono === uid());
      if (ch.type === 'removed') {
        // a ficha é minha e saiu da mesa por outro aparelho ou pelo mestre: ela continua comigo, mas fora da mesa
        if (minha) local.mesas = (local.mesas || []).filter(x => x !== id);
        else estado.personagens = estado.personagens.filter(p => p.id !== cid);
        enviados.fichas.delete(cid); mexeu = true; continue;
      }
      const d = ch.doc.data();
      if (minha && d.uid !== uid()) continue; // ninguém troca o meu personagem usando o id dele
      if (d.uid === uid() && estado.apagados?.[cid]) { F.deleteDoc(ch.doc.ref).catch(erro); continue; } // apagado em outro aparelho
      enviados.fichas.set(cid, d.j);
      const p = { ...JSON.parse(d.j), dono: d.uid, jogador: d.jogador, mesa: id };
      const i = estado.personagens.findIndex(x => x.id === cid);
      if (i >= 0) estado.personagens[i] = { ...estado.personagens[i], ...p }; else estado.personagens.push(p);
      mexeu = true;
    }
    if (mexeu) { aplicandoRemoto = true; mudou('personagens'); aplicandoRemoto = false; if (!souMestre()) agendar('dados', salvarDados, 1500); }
    chegou('fichas');
    // ficha nova na mesa: o token ligado a ela passa a ter dono
    if (mexeu && mestre) agendar('mapa', enviarMapa, 250);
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
const marcaToken = (j, donos) => `${j}|${donos ? donos.join() : 'sem donos'}`;
async function enviarMapa(forcar = false) {
  const mid = NUVEM.mesa?.id; if (!mid || !mapaPronto()) return;
  const mestre = souMestre(), { tokens, ...cfg } = estado.mesa;
  const ref = (...p) => F.doc(db, 'mesas', mid, ...p);
  // O que troca de lugar (escondido <-> visível) sai de um e entra no outro na mesma gravação.
  const ops = [], em = Date.now();
  if (mestre) {
    // imagem enviada (data URL) vai num documento separado, mas na mesma gravação:
    // senão o mapa antigo voltaria enquanto a imagem sobe
    const src = cfg.fundo?.startsWith('data:') ? cfg.fundo : '';
    if (src) cfg.fundo = '@nuvem';
    if (forcar === true || src !== enviados.fundo) { enviados.fundo = src; lembrar('fundo', '', src); recemMandados.add('fundo'); ops.push([src.length, b => b.set(ref('estado', 'fundo'), { src })]); }
  }
  if (mestre) {
    const { publicos, segredos } = separarDesenhos(cfg.des);
    if (!semSegredos) {
      cfg.des = publicos;
      const sj = JSON.stringify(segredos);
      if (forcar === true || sj !== enviados.segMapa) { enviados.segMapa = sj; lembrar('segredos', '', sj); ops.push([sj.length, b => b.set(ref('segredos', 'mapa'), { j: sj, em })]); }
    }
    const j = JSON.stringify(cfg);
    if (forcar === true || j !== enviados.mapa) { enviados.mapa = j; lembrar('mapa', '', j); recemMandados.add('mapa'); ops.push([j.length, b => b.set(ref('estado', 'mapa'), { j, em })]); }
  }
  // tokens: um documento por token, para que cada jogador mexa só no seu
  const ids = { tokens: new Set(), ocultos: new Set() };
  for (const t of tokens) {
    const onde = mestre && t.oculto && !semSegredos ? 'ocultos' : 'tokens';
    ids[onde].add(t.id);
    if (!mestre && !podeMexer(t)) continue;
    const j = JSON.stringify(t), donos = donosDoToken(t, estado.personagens, uid()), marca = marcaToken(j, donos);
    if (enviados[onde].get(t.id) === marca) continue;
    enviados[onde].set(t.id, marca); lembrar(onde, t.id, j); recemMandados.add(t.id);
    ops.push([j.length, b => b.set(ref(onde, t.id), { j, donos, em })]);
  }
  // o mestre tira qualquer token; o jogador, só os dele
  const meu = (marca) => marca.slice(marca.lastIndexOf('|') + 1).split(',').includes(uid());
  for (const onde of ['tokens', 'ocultos']) for (const [id, marca] of [...enviados[onde]]) {
    if (ids[onde].has(id) || !(mestre || meu(marca))) continue;
    enviados[onde].delete(id); lembrar(onde, id, null); recemMandados.add(id); ops.push([0, b => b.delete(ref(onde, id))]);
  }
  await gravar(ops);
  // esconder ou mostrar um token também muda o que o combate revela
  if (mestre) await enviarCombate();
}
async function gravar(ops) {
  // ops: [tamanho, gravação]. Retratos podem ser grandes e uma gravação aceita até 10 MB, então divide em grupos.
  // As exclusões vêm por último, para nada sumir se um grupo falhar.
  while (ops.length) {
    const lote = F.writeBatch(db);
    for (let peso = 0, n = 0; ops.length && n < 200 && (!n || peso + ops[0][0] < 3e6); n++) { const [t, f] = ops.shift(); peso += t; f(lote); }
    await lote.commit();
  }
}
async function enviarCombate() {
  const mid = NUVEM.mesa?.id; if (!mid || !mapaPronto()) return;
  const escondidos = new Set(souMestre() && !semSegredos ? estado.mesa.tokens.filter(t => t.oculto).map(t => t.id) : []);
  const { publico, segredos } = separarCombate(estado.combate, escondidos);
  const j = JSON.stringify(publico), sj = JSON.stringify(segredos), em = Date.now(), ops = [];
  if (souMestre() && !semSegredos && sj !== enviados.segCombate) { enviados.segCombate = sj; ops.push([sj.length, b => b.set(F.doc(db, 'mesas', mid, 'segredos', 'combate'), { j: sj, em })]); }
  if (j !== enviados.combate) { enviados.combate = j; ops.push([j.length, b => b.set(F.doc(db, 'mesas', mid, 'estado', 'combate'), { j, em })]); }
  await gravar(ops);
}

// ---------- pacote de sistema da mesa ----------
let pacoteLido = '';
const pacoteLocal = (id) => estado.pacotesImportados.find(p => p.id === id) || estado.pacotesMesa?.[id];
// O mestre manda o sistema em uso. Pacote embutido vai só pelo id; o importado vai inteiro.
async function enviarPacote() {
  const M = NUVEM.mesa; if (!M || !souMestre()) return;
  const id = estado.pacoteAtivo, p = pacoteLocal(id);
  const { versao, partes } = p ? dividirPacote(p) : { versao: '', partes: [] };
  if (id === M.pacote && versao === (M.pacoteV || '')) return;
  if (partes.length > MAX_PARTES) { avisar('erro:Esse pacote é grande demais para a mesa online. Os jogadores não vão recebê-lo.'); return; }
  pacoteLido = `${id}@${versao}`; NUVEM.pacote = p || null; // este aparelho já está com ele
  const lote = F.writeBatch(db);
  partes.forEach((j, n) => lote.set(F.doc(db, 'mesas', M.id, 'pacote', String(n)), { v: versao, j }));
  for (let n = partes.length; n < (M.pacoteN || 0); n++) lote.delete(F.doc(db, 'mesas', M.id, 'pacote', String(n)));
  lote.update(F.doc(db, 'mesas', M.id), { pacote: id, pacoteV: versao, pacoteN: partes.length });
  try { await lote.commit(); }
  catch (e) { if (e?.code !== 'permission-denied') throw e; console.warn('[nuvem] regras antigas: o pacote não foi enviado'); }
}
async function receberPacote() {
  const M = NUVEM.mesa; if (!M?.pacote) return;
  const chave = `${M.pacote}@${M.pacoteV || ''}`;
  if (chave === pacoteLido) return;
  const primeira = !pacoteLido;
  pacoteLido = chave;
  let p = null;
  if (M.pacoteV) {
    const meu = pacoteLocal(M.pacote);
    if (meu && dividirPacote(meu).versao === M.pacoteV) p = meu;
    else {
      try {
        const docs = await Promise.all(Array.from({ length: Math.min(M.pacoteN || 0, MAX_PARTES) }, (_, n) => F.getDoc(F.doc(db, 'mesas', M.id, 'pacote', String(n)))));
        if (docs.some(d => d.data()?.v !== M.pacoteV)) throw new Error('partes de versões diferentes');
        p = JSON.parse(docs.map(d => d.data().j).join(''));
        const r = validarPacote(p);
        if (!r.ok || p.id !== M.pacote) throw new Error(r.erros[0] || 'id diferente');
      } catch (e) {
        console.warn('[nuvem] pacote', e);
        if (pacoteLido === chave) pacoteLido = '';
        if (NUVEM.mesa?.id === M.id) avisar('erro:Não consegui baixar o sistema desta mesa. Entre de novo para tentar outra vez.');
        return;
      }
    }
    if (NUVEM.mesa?.id !== M.id || pacoteLido !== chave) return; // saiu da mesa ou já veio outro
    // fica neste aparelho para a ficha abrir fora da mesa; guarda só os que alguma ficha usa
    const usados = Object.entries(estado.pacotesMesa || {}).filter(([k]) => estado.personagens.some(c => c.pacote === k));
    estado.pacotesMesa = { ...Object.fromEntries(usados), [p.id]: p };
  }
  NUVEM.pacote = p;
  estado.pacoteAtivo = M.pacote;
  aplicandoRemoto = true; mudou('pacote'); aplicandoRemoto = false;
  if (!primeira && !souMestre()) avisar('erro:O mestre trocou ou atualizou o sistema da mesa.');
  // mesa criada antes de o pacote ir junto: o mestre manda agora
  if (souMestre() && !M.pacoteV && pacoteLocal(M.pacote)) agendar('pacote', enviarPacote, 400);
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

// Apaga um personagem meu em todos os aparelhos e o tira das mesas. O de outra pessoa, o mestre só tira da mesa.
export function apagarPersonagem(p) {
  const meu = !p.dono || p.dono === uid();
  if (meu && !p.demo) estado.apagados = juntarApagados(estado.apagados, { [p.id]: Date.now() });
  estado.personagens = estado.personagens.filter(x => x.id !== p.id);
  estado.mesa.tokens.forEach(t => { if (t.cid === p.id) t.cid = null; });
  mudou('personagens'); mudou('mesa');
  if (!db || !uid()) return;
  for (const mid of new Set([...(meu ? p.mesas || [] : []), ...(NUVEM.mesa ? [NUVEM.mesa.id] : [])])) {
    F.deleteDoc(F.doc(db, 'mesas', mid, 'fichas', p.id)).catch(e => console.warn('[nuvem] ficha', mid, e?.code || e));
  }
}

// nome que pode ir para o chat da mesa: o de um token escondido não vai
export const nomePublico = (t) => (NUVEM.mesa && t?.oculto ? NOME_ESCONDIDO : t?.nome);

// quem pode mexer num token: o mestre, o dono do token ou o dono do personagem ligado
export function podeMexer(t) {
  if (souMestre()) return true;
  if (t.dono === uid()) return true;
  const p = t.cid && estado.personagens.find(x => x.id === t.cid);
  return !!p && (!p.dono || p.dono === uid());
}

// ---------- dano entre jogadores e mestre ----------
// a vida de um personagem fica na ficha dele; a dos outros tokens, no próprio token
export function vidaDeOutro(t) {
  if (souMestre()) return false;
  const p = t.cid && estado.personagens.find(x => x.id === t.cid);
  return p ? !!p.dono && p.dono !== uid() : !!t.cid || !podeMexer(t);
}
// O jogador não pode mudar o token dos outros: ele pede o dano, e o aparelho do mestre aplica.
export function pedirDano(t, valor, secreta = false) {
  const mid = NUVEM.mesa?.id; if (!mid) return;
  F.addDoc(F.collection(db, 'mesas', mid, 'danos'), { uid: uid(), tid: t.id, valor, hora: Date.now(), ...(secreta ? { secreta } : {}) }).catch(e => {
    console.warn('[nuvem] dano', e?.code || e);
    avisar(`erro:O dano em ${t.nome} não chegou ao mestre. Avise a mesa.`);
  });
}
let danos = [], aplicando = false;
async function aplicarDanos() {
  if (aplicando || faltaChegar.size || !danos.length) return;
  aplicando = true;
  const fila = danos, mid = NUVEM.mesa.id;
  try {
    while (fila === danos && fila.length) {
      const d = fila[0], ref = F.doc(db, 'mesas', mid, 'danos', d.id);
      // só aplica quem conseguiu apagar o pedido: com a mesa aberta em dois aparelhos, o dano entra uma vez
      const meu = await F.runTransaction(db, async (t) => { if (!(await t.get(ref)).exists()) return false; t.delete(ref); return true; });
      if (fila !== danos) break;
      fila.shift();
      if (!meu) continue;
      avisar({ dano: d });
      // grava já: se outra mudança chegasse antes, o mapa seria redesenhado sem o dano
      await Promise.all([enviarMapa(), enviarFichas()]);
    }
  } catch (e) { erro(e); } // sem conexão: o pedido continua na fila e entra com o próximo
  finally { aplicando = false; }
  if (fila !== danos) aplicarDanos();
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
// Rolagem secreta: vai para o mestre; a do próprio mestre fica só com ele. Os outros aparelhos nunca recebem.
export const postarSecreto = (msg) => sussurrar(NUVEM.mesa.mestre, '', msg);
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
