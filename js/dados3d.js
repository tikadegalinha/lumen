// Lumen: dados 3D que rolam pela mesa. Só mostram o que o motor (js/dice.js) já sorteou: nada é sorteado aqui.
// O resultado de cada dado vai na própria mensagem do chat (campo dados3d). Quem recebe a mensagem vê os dados caírem;
// quem não recebe (rolagem secreta) não vê nada. A animação sai do id da mensagem, então é a mesma em todos os aparelhos.
// Desenho em canvas 2D, sem biblioteca: os sólidos são convexos, basta pintar as faces viradas para a câmera.
import { estado, mudou, ouvir } from './store.js';
import { aoMudarNuvem } from './nuvem.js';

export const MAX_NA_MESA = 20;             // acima disso a legenda diz quantos ficaram de fora
const MAX_ROTULO = 6;

// ---------- o que vai na mensagem ----------
// { f: faces, d: [[posição da face, marcas], ...] }. f é um número (1 a n) ou a lista de faces.
// Marcas: x descartado, e explodiu, s sucesso, f falha
export function codificar(rolagens, dano = []) {
  const grupos = [];
  let livres = MAX_NA_MESA, fora = 0;
  const juntar = (lista, cor) => {
    for (const r of lista) {
      const n = r.faces.length, simples = r.faces[0] === 1 && r.faces[n - 1] === n;
      const dados = r.dados.slice(0, livres);
      livres -= dados.length; fora += r.dados.length - dados.length;
      if (!dados.length) continue;
      grupos.push({
        f: simples ? n : r.fate ? 'F' : r.faces.slice(0, 20), ...(cor ? { dano: 1 } : {}),
        d: dados.map(x => [x.v, (x.mantido ? '' : 'x') + (x.explodiu ? 'e' : '') + (x.sucesso ? 's' : '') + (x.falha ? 'f' : '')]),
      });
    }
  };
  juntar(rolagens, false); juntar(dano, true);
  return grupos.length ? JSON.stringify({ g: grupos, ...(fora ? { fora } : {}) }) : '';
}

// o que veio da mesa pode ter sido escrito por qualquer um: confere tudo e devolve null se não servir
export function decodificar(texto) {
  let o;
  try { o = JSON.parse(texto); } catch { return null; }
  if (!Array.isArray(o?.g)) return null;
  const num = Number.isFinite, dados = [];
  for (const g of o.g) {
    if (!Array.isArray(g?.d)) return null;
    const lista = g.f === 'F' ? [-1, 0, 1] : g.f;
    const ok = Array.isArray(lista) ? lista.length > 0 && lista.length <= 20 && lista.every(num) : Number.isInteger(lista) && lista >= 1 && lista <= 10000;
    if (!ok) return null;
    for (const x of g.d) {
      if (dados.length >= MAX_NA_MESA) break;
      if (!Array.isArray(x) || !num(x[0])) return null;
      const m = String(x[1] ?? '');
      dados.push({ faces: lista, fate: g.f === 'F', v: x[0], dano: !!g.dano, fora: m.includes('x'), explodiu: m.includes('e'), sucesso: m.includes('s'), falha: m.includes('f') });
    }
  }
  return dados.length ? { dados, sobra: Number.isInteger(o.fora) && o.fora > 0 ? o.fora : 0 } : null;
}

// ---------- contas de 3D ----------
const ponto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const menos = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vezes = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a) => vezes(a, 1 / Math.hypot(...a));
// matrizes 3x3 guardadas por linhas
const aplicar = (M, v) => [ponto(M[0], v), ponto(M[1], v), ponto(M[2], v)];
const multiplicar = (A, B) => {
  const col = [0, 1, 2].map(j => [B[0][j], B[1][j], B[2][j]]);
  return A.map(l => col.map(c => ponto(l, c)));
};
function girar([x, y, z], a) {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  return [[t * x * x + c, t * x * y - s * z, t * x * z + s * y], [t * x * y + s * z, t * y * y + c, t * y * z - s * x], [t * x * z - s * y, t * y * z + s * x, t * z * z + c]];
}
// leva os eixos (cima, normal) do dado para os da mesa
function alinhar(cima, normal, paraCima, paraNormal) {
  const base = (u, n) => { const w = unit(menos(u, vezes(n, ponto(u, n)))); return [cruz(w, n), w, n]; };
  const A = base(cima, normal), B = base(paraCima, paraNormal);
  return [0, 1, 2].map(i => [0, 1, 2].map(j => A.reduce((s, l, k) => s + B[k][i] * l[j], 0)));
}

// ---------- sólidos ----------
const OURO = (1 + Math.sqrt(5)) / 2;
const sinais = (f) => [1, -1].flatMap(a => [1, -1].flatMap(b => f(a, b)));
const VERTICES = {
  4: () => [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
  6: () => sinais((a, b) => [[a, b, 1], [a, b, -1]]),
  8: () => [1, -1].flatMap(a => [[a, 0, 0], [0, a, 0], [0, 0, a]]),
  10: () => {
    const alto = 1.12, c = Math.cos(Math.PI / 5), h = alto * (1 - c) / (1 + c); // altura que deixa as pipas planas
    return [[0, 0, alto], [0, 0, -alto], ...Array.from({ length: 10 }, (_, i) => [Math.cos(i * Math.PI / 5), Math.sin(i * Math.PI / 5), i % 2 ? h : -h])];
  },
  12: () => [...sinais((a, b) => [[a, b, 1], [a, b, -1]]), ...sinais((a, b) => [[0, a / OURO, b * OURO], [a / OURO, b * OURO, 0], [a * OURO, 0, b / OURO]])],
  20: () => sinais((a, b) => [[0, a, b * OURO], [a, b * OURO, 0], [a * OURO, 0, b]]),
};
const TAMANHO = { 4: 1.25, 6: 1.12, 8: 1.12, 10: 1.12, 12: 1.12, 20: 1.16 };
const prontos = {};
// { vs, faces: [{ vs, n, c, cima, raio }] }: vértices no raio 1, faces em ordem, normal para fora
export function solido(n) {
  if (prontos[n]) return prontos[n];
  let vs = VERTICES[n]();
  const maior = Math.max(...vs.map(v => Math.hypot(...v)));
  vs = vs.map(v => vezes(v, TAMANHO[n] / maior));
  const faces = [], vistas = new Set();
  for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) for (let k = j + 1; k < vs.length; k++) {
    let nn = cruz(menos(vs[j], vs[i]), menos(vs[k], vs[i]));
    if (Math.hypot(...nn) < 1e-6) continue;
    nn = unit(nn);
    let d = ponto(nn, vs[i]);
    if (d < 0) { nn = vezes(nn, -1); d = -d; }
    if (vs.some(v => ponto(nn, v) > d + 1e-6)) continue;
    const meus = vs.map((v, q) => q).filter(q => ponto(nn, vs[q]) > d - 1e-6), chave = meus.join();
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    // centro do número: o ponto mais longe das bordas fica perto da média dos vértices
    const c = vezes(meus.reduce((s, q) => [s[0] + vs[q][0], s[1] + vs[q][1], s[2] + vs[q][2]], [0, 0, 0]), 1 / meus.length);
    const e1 = unit(menos(vs[meus[0]], c)), e2 = cruz(nn, e1);
    const ang = (q) => { const p = menos(vs[q], c); return Math.atan2(ponto(p, e2), ponto(p, e1)); };
    meus.sort((a, b) => ang(a) - ang(b));
    // o número aponta para um vértice (no d6, para uma aresta; no d10, para a ponta da pipa)
    let cima = e1;
    if (n === 6) cima = unit(menos(vezes([0, 1, 2].map(t => vs[meus[0]][t] + vs[meus[1]][t]), 0.5), c));
    if (n === 10) cima = unit(menos(vs[meus.find(q => q < 2)], c));
    const raio = Math.min(...meus.map((q, t) => {
      const a = vs[q], b = vs[meus[(t + 1) % meus.length]], ab = menos(b, a);
      return Math.hypot(...cruz(ab, menos(c, a))) / Math.hypot(...ab);
    }));
    faces.push({ vs: meus, n: nn, c, cima, raio });
  }
  return (prontos[n] = { vs, faces: emPares(faces) });
}
// faces opostas ficam nas posições i e última-i: assim somam sempre o mesmo, como num dado de verdade
function emPares(faces) {
  if (faces.length === 4) return faces;
  const resta = [...faces], ini = [], fim = [];
  while (resta.length) {
    const a = resta.shift(), b = resta.splice(resta.findIndex(f => ponto(f.n, a.n) < -0.999), 1)[0];
    if (ini.length % 2) { ini.push(b); fim.unshift(a); } else { ini.push(a); fim.unshift(b); }
  }
  return [...ini, ...fim];
}

// Diz com que sólidos e números um dado aparece. Cada peça: { lados, nomes, alvo }, e "alvo" é a face que fica para cima.
// O d100 vira dois d10 (dezena e unidade), como na mesa.
export function pecas(dado) {
  const { faces, v, fate } = dado, lista = Array.isArray(faces);
  const nome = (x) => (fate ? (x > 0 ? '+' : x < 0 ? '−' : '') : String(x).replace('.', ',').slice(0, MAX_ROTULO));
  if (faces === 100 && Number.isInteger(v) && v >= 1 && v <= 100) {
    const dez = Math.floor((v % 100) / 10), uni = v % 10;
    return [{ lados: 10, nomes: Array.from({ length: 10 }, (_, i) => (i ? `${i}0` : '00')), alvo: dez }, { lados: 10, nomes: Array.from({ length: 10 }, (_, i) => String(i)), alvo: uni }];
  }
  const n = lista ? faces.length : faces;
  // faces que se repetem certinho num sólido (d2 e d3 num cubo, d5 num d10); as outras usam o sólido maior mais próximo
  const lados = [4, 6, 8, 10, 12, 20].find(s => s % n === 0 && !(s === 4 && n < 4)) || [6, 8, 10, 12, 20].find(s => s >= n) || 20;
  const valor = (i) => (lista ? faces[i % n] : n <= 20 ? (i % n) + 1 : 1 + ((i * 7919) % n));
  const nomes = Array.from({ length: lados }, (_, i) => nome(valor(i)));
  let alvo = nomes.indexOf(nome(v));
  if (alvo < 0) { alvo = lados - 1; nomes[alvo] = nome(v); } // d1000 e outros sem sólido próprio: a face de cima mostra o que saiu
  return [{ lados, nomes, alvo }];
}

// posição final: a face sorteada para cima (no d4, o vértice), com o número quase em pé para quem olha
export function poseFinal(lados, alvo, giro = 0) {
  const s = solido(lados), paraCima = [Math.sin(giro), Math.cos(giro), 0];
  if (lados === 4) {
    const v = unit(s.vs[alvo]), frente = s.faces.find(f => f.vs.includes(alvo));
    return alinhar(frente.n, v, vezes(paraCima, -1), [0, 0, 1]);
  }
  const f = s.faces[alvo];
  return alinhar(f.cima, f.n, paraCima, [0, 0, 1]);
}
// que face (ou vértice) está para cima numa pose: usado nos testes
export function lidoEm(lados, M) {
  const s = solido(lados), dirs = lados === 4 ? s.vs : s.faces.map(f => f.n);
  const alturas = dirs.map(d => aplicar(M, d)[2]);
  return alturas.indexOf(Math.max(...alturas));
}

// sorteio repetível, só para o jeito de rolar (de onde vem, quanto quica)
export function semente(texto) {
  let h = 2166136261;
  for (const c of String(texto)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9 | 0; const x = Math.imul(h ^ (h >>> 13), 3266489909); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
}

// Monta a jogada: tempos em ms e distâncias em raios de dado, para servir a qualquer tela.
export function montarJogada(id, dados) {
  const s = semente(id), lado = s() < 0.5 ? -1 : 1, rumo = (s() - 0.5) * 0.9;
  let atraso = 0;
  const lista = dados.flatMap((d) => {
    atraso = d.explodiu ? atraso + 380 : s() * 140;
    atraso = Math.min(atraso, 1500);
    return pecas(d).map((p) => {
      const a = rumo + (s() - 0.5) * 0.25, dir = [lado * Math.cos(a), Math.sin(a), 0];
      return {
        ...p, dano: d.dano, fora: d.fora, sucesso: d.sucesso, falha: d.falha, dir, eixo: [-dir[1], dir[0], 0],
        final: poseFinal(p.lados, p.alvo, (s() - 0.5) * 0.6), voltas: 11 + s() * 5, pulo: 2.2 + s() * 1.6, torto: (s() - 0.5) * 1.2,
        inicio: atraso + s() * 60, dura: 1050 + s() * 250,
      };
    });
  });
  return { pecas: lista, fim: Math.max(...lista.map(p => p.inicio + p.dura)) };
}
// onde a peça está no instante t: falta (1 na entrada, 0 parada), altura do pulo e orientação
export function instante(p, t) {
  const u = Math.max(0, Math.min(1, (t - p.inicio) / p.dura));
  if (u >= 1) return { falta: 0, pulo: 0, M: p.final, parado: true };
  const falta = (1 - u) ** 1.5, quica = Math.abs(Math.cos(u * Math.PI * 2.5)) * (1 - u) ** 2 * p.pulo;
  const M = multiplicar(girar(p.eixo, -falta * p.voltas), multiplicar(girar([0, 0, 1], falta * p.torto), p.final));
  return { falta, pulo: quica, M, parado: false };
}

// ---------- tela ----------
const INCLINA = 0.44, COS = Math.cos(INCLINA), SEN = Math.sin(INCLINA); // câmera um pouco de lado, para ver o volume
const LUZ = unit([-0.45, 0.35, 0.85]);
const CORES = [[178, 52, 48], [38, 98, 178], [32, 128, 92], [122, 66, 170], [184, 104, 24], [24, 122, 138], [172, 56, 118]];
const COR_DANO = [62, 64, 78];
const corDe = (autor) => CORES[Math.floor(semente(autor)() * CORES.length)];

// números prontos em imagens pequenas: girar uma imagem custa menos do que redesenhar a letra a cada quadro
const carimbos = new Map();
function carimbo(texto, cor, risco) {
  const k = `${texto}|${cor}|${risco}`;
  let c = carimbos.get(k);
  if (!c) {
    if (carimbos.size > 300) carimbos.clear();
    c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = cor; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `700 ${[104, 104, 84, 60, 46, 38, 32][Math.min(6, texto.length)]}px system-ui, sans-serif`;
    x.fillText(texto, 64, 68);
    if (risco) x.fillRect(44, 112, 40, 8); // 6 e 9 não se confundem
    carimbos.set(k, c);
  }
  return c;
}

function pintarPeca(ctx, p, q, cx, cy, r, cor, opaco) {
  const s = solido(p.lados), vs = s.vs.map(v => aplicar(q.M, v));
  const chao = -Math.min(...vs.map(v => v[2])), z0 = chao + q.pulo;      // o ponto mais baixo encosta na mesa
  const tx = (v) => cx + v[0] * r, ty = (v) => cy - (v[1] * COS + (v[2] + z0) * SEN) * r;
  ctx.globalAlpha = opaco;
  // sombra
  const longe = 1 + q.pulo * 0.25;
  for (const [k, a] of [[1.12, 0.16], [0.86, 0.22]]) {
    ctx.beginPath(); ctx.ellipse(cx + r * (0.22 + q.pulo * 0.25), cy + r * (0.12 + q.pulo * 0.1), r * k * longe, r * k * 0.86 * longe, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(0,0,0,${a / longe})`; ctx.fill();
  }
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1, r * 0.045);
  s.faces.forEach((f, i) => {
    const n = aplicar(q.M, f.n), frente = n[2] * COS - n[1] * SEN;
    if (frente <= 0.02) return;
    const luz = 0.56 + 0.56 * Math.max(0, ponto(n, LUZ)), tom = (k) => `rgb(${cor.map(c => Math.min(255, Math.round(c * k + (k > 1 ? 40 * (k - 1) : 0)))).join()})`;
    ctx.beginPath();
    f.vs.forEach((v, t) => ctx[t ? 'lineTo' : 'moveTo'](tx(vs[v]), ty(vs[v])));
    ctx.closePath();
    ctx.fillStyle = tom(luz); ctx.fill();
    ctx.strokeStyle = tom(luz * 1.28); ctx.stroke();
    if (frente < 0.12) return;
    // o número é uma imagem colada na face: a câmera sem perspectiva permite uma transformação só
    const colar = (texto, centro, cima, tam, vale) => {
      if (!texto) return;
      const y = aplicar(q.M, cima), x = cruz(y, n), c = aplicar(q.M, centro), k = tam * r / 128;
      ctx.save();
      ctx.transform(x[0] * k, -(x[1] * COS + x[2] * SEN) * k, -y[0] * k, (y[1] * COS + y[2] * SEN) * k, tx(c), ty(c));
      ctx.drawImage(carimbo(texto, vale && q.parado ? '#ffe9a8' : '#fff', p.lados > 8 && /^[69]+$/.test(texto)), -64, -64);
      ctx.restore();
    };
    if (p.lados === 4) for (const v of f.vs) { const cima = unit(menos(s.vs[v], f.c)); colar(p.nomes[v], f.c.map((c, t) => c + cima[t] * f.raio * 0.95), cima, f.raio * 1.15, v === p.alvo); }
    else colar(p.nomes[i], p.lados === 10 ? f.c.map((c, t) => c - f.cima[t] * 0.04) : f.c, f.cima, f.raio * (p.lados === 6 ? 1.5 : p.lados === 10 ? 1.75 : p.lados === 20 ? 1.9 : 1.6), i === p.alvo);
  });
  if (q.parado && (p.sucesso || p.falha)) {
    ctx.beginPath(); ctx.ellipse(cx, cy - chao * SEN * r, r * 1.32, r * 1.32, 0, 0, Math.PI * 2);
    ctx.strokeStyle = p.sucesso ? '#5cc28a' : '#e26d5c'; ctx.lineWidth = Math.max(2, r * 0.08); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// lugares de n peças em volta de um centro, em linhas, sem encostar
export function lugares(n, larg, alt) {
  let melhor = null;
  for (let cols = 1; cols <= n; cols++) {
    const linhas = Math.ceil(n / cols), r = Math.min(46, larg * 0.9 / (cols * 2.7), alt * 0.8 / (linhas * 2.7));
    if (!melhor || r > melhor.r + 0.01) melhor = { r, cols, linhas };
  }
  const { r, cols, linhas } = melhor;
  return { r, pos: Array.from({ length: n }, (_, i) => {
    const l = Math.floor(i / cols), nesta = l === linhas - 1 ? n - cols * l : cols;
    return [(i % cols - (nesta - 1) / 2) * 2.7 * r, (l - (linhas - 1) / 2) * 2.7 * r];
  }) };
}

const PARADO = 1500, SOME = 250, MAX_FILA = 3, ESPERA_MAXIMA = 600000;

export function iniciarDados3d() {
  const semMovimento = matchMedia('(prefers-reduced-motion: reduce)');
  const ligado = () => estado.dados3d ?? !semMovimento.matches;
  const el = document.createElement('div');
  el.id = 'dados-3d'; el.className = 'dados-3d'; el.hidden = true; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<canvas></canvas><div class="dados-3d-legenda" hidden><small></small><b></b></div>';
  document.body.append(el);
  const canvas = el.firstChild, ctx = canvas.getContext('2d'), legenda = el.lastChild;

  let vistos = new Set(estado.chat.map(m => m.id)), entrouEm = 0, primeira = false, ultimaHora = 0;
  const fila = [], escondidas = new Set();
  let atual = null, quadro = 0, relogio = 0, nitidez = 2;

  // ---------- quais mensagens rolam ----------
  function novas() {
    const chegaram = estado.chat.filter(m => !vistos.has(m.id));
    if (!chegaram.length) return;
    // ao entrar numa mesa, a conversa que já estava lá não rola de novo; ao voltar da falta de internet, o que é antigo também não
    const desde = primeira ? entrouEm : ultimaHora - ESPERA_MAXIMA;
    primeira = false;
    vistos = new Set(estado.chat.map(m => m.id));
    const rolam = chegaram.filter(m => (m.hora || 0) >= desde && m.tipo === 'rolagem' && m.dados3d);
    ultimaHora = Math.max(ultimaHora, Date.now(), ...chegaram.map(m => m.hora || 0));
    if (!ligado() || document.hidden) return;
    for (const m of rolam.slice(-MAX_FILA)) {
      const r = decodificar(m.dados3d);
      if (r) { fila.push({ m, r }); escondidas.add(m.id); }
    }
    while (fila.length > MAX_FILA) escondidas.delete(fila.shift().m.id); // muita gente rolando: fica o mais recente
    if (!atual) proxima(); else if (atual.caiu) apressar();
  }
  // vem antes do chat na fila de avisos, para a mensagem já nascer com o resultado guardado
  ouvir((ev) => { if (ev.tipo === 'chat') novas(); });
  aoMudarNuvem((ev) => {
    if (ev === 'vai-abrir-mesa') { limpar(); entrouEm = Date.now(); primeira = true; vistos = new Set(); }
  });

  // ---------- jogada na tela ----------
  function area() {
    const m = document.querySelector('.mesa').getBoundingClientRect();
    // no celular o painel e a ficha cobrem o mapa: aí os dados caem por cima de tudo
    const coberto = innerWidth <= 760 && (document.body.classList.contains('painel-aberto') || !document.querySelector('#ficha').hidden);
    el.classList.toggle('por-cima', coberto);
    return coberto ? { left: 0, top: 0, width: innerWidth, height: innerHeight } : m;
  }
  function medir() {
    const a = area(), dpr = Math.min(window.devicePixelRatio || 1, nitidez);
    Object.assign(el.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
    canvas.width = Math.round(a.width * dpr); canvas.height = Math.round(a.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    Object.assign(atual, { larg: a.width, alt: a.height, ...lugares(atual.pecas.length, Math.min(a.width, 720), Math.min(a.height * 0.6, 420)) });
    legenda.style.top = `${a.height * 0.46 + Math.max(...atual.pos.map(p => p[1])) + atual.r * 1.7}px`;
  }
  function proxima() {
    const x = fila.shift();
    if (!x) { el.hidden = true; atual = null; return; }
    atual = { ...montarJogada(x.m.id, x.r.dados), m: x.m, sobra: x.r.sobra, cor: corDe(x.m.autor), t0: performance.now(), caiu: false, some: Infinity, quadros: 0 };
    el.hidden = false; legenda.hidden = true;
    medir();
    // o resultado sai na hora certa mesmo se o aparelho não conseguir desenhar
    clearTimeout(relogio); relogio = setTimeout(cair, atual.fim);
    cancelAnimationFrame(quadro); quadro = requestAnimationFrame(pintar);
  }
  const agora = () => performance.now() - atual.t0;
  function mostrarNoChat(ids) { let tinha = false; for (const id of ids) tinha = escondidas.delete(id) || tinha; if (tinha) mudou('chat'); }
  function cair() {
    if (!atual || atual.caiu) return;
    const { m, sobra } = atual;
    atual.caiu = true; atual.some = agora() + PARADO;
    legenda.className = `dados-3d-legenda ${['critico', 'falha'].includes(m.marca) ? m.marca : ''}`;
    legenda.firstChild.textContent = [m.autor, m.rotulo, sobra ? `mais ${sobra} ${sobra === 1 ? 'dado' : 'dados'}` : ''].filter(Boolean).join(' · ');
    legenda.lastChild.textContent = m.total;
    legenda.hidden = false;
    if (fila.length) apressar();
    clearTimeout(relogio); relogio = setTimeout(acabar, atual.some + SOME - agora());
    mostrarNoChat([m.id]);
  }
  // tem outra rolagem esperando: esta fica menos tempo parada
  function apressar() {
    atual.some = Math.min(atual.some, agora() + 600);
    clearTimeout(relogio); relogio = setTimeout(acabar, atual.some + SOME - agora());
    cancelAnimationFrame(quadro); quadro = requestAnimationFrame(pintar);
  }
  function acabar() { clearTimeout(relogio); cancelAnimationFrame(quadro); proxima(); }
  function limpar() {
    clearTimeout(relogio); cancelAnimationFrame(quadro);
    fila.length = 0; atual = null; el.hidden = true;
    mostrarNoChat([...escondidas]);
  }

  function pintar() {
    if (!atual) return;
    const t = agora(), { larg, alt, r, pos, cor } = atual;
    // aparelho lento: menos nitidez, o mesmo movimento
    if (++atual.quadros === 10 && t > 400 && nitidez > 1) { nitidez = 1; medir(); }
    ctx.clearRect(0, 0, larg, alt);
    const some = t > atual.some ? Math.max(0, 1 - (t - atual.some) / SOME) : 1;
    legenda.style.opacity = some;
    const vem = Math.hypot(larg, alt) * 0.62 + r * 3;
    atual.pecas.map((p, i) => ({ p, q: instante(p, t), i })).filter(x => t >= x.p.inicio)
      .map(x => ({ ...x, cx: larg / 2 + pos[x.i][0] - x.p.dir[0] * x.q.falta * vem, cy: alt * 0.46 + pos[x.i][1] + x.p.dir[1] * x.q.falta * vem }))
      .sort((a, b) => a.cy - b.cy)
      .forEach(({ p, q, cx, cy }) => pintarPeca(ctx, p, q, cx, cy, r, p.dano ? COR_DANO : cor, some * (p.fora && atual.caiu ? 0.35 : 1)));
    // parado: não gasta bateria até a hora de sumir
    if (atual.caiu && some === 1) { quadro = 0; const j = atual; setTimeout(() => { if (atual === j) { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(pintar); } }, Math.max(0, atual.some - agora())); return; }
    quadro = requestAnimationFrame(pintar);
  }

  // um toque tira os dados que já caíram da frente
  document.addEventListener('pointerdown', () => { if (atual?.caiu) { atual.some = Math.min(atual.some, agora()); apressar(); } }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) limpar(); });
  addEventListener('resize', () => { if (atual) { medir(); cancelAnimationFrame(quadro); quadro = requestAnimationFrame(pintar); } });

  return {
    ligado,
    alternar() { estado.dados3d = !ligado(); if (!estado.dados3d) limpar(); mudou('dados3d'); return estado.dados3d; },
    // enquanto os dados rolam, o chat não conta o resultado
    rolando: (m) => escondidas.has(m.id),
  };
}
