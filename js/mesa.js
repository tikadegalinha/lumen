// Lumen: o mapa de batalha (canvas).
// Cenário com imagem ou chão, grade de colunas × linhas, tokens com imagem,
// régua, áreas, desenho (caneta, paredes, portas, armadilhas), névoa,
// visão dinâmica com luz, auras, sinais, seleção em grupo e desfazer.
import { estado, mudou, ouvir, novoId } from './store.js';
import { distanciaCasas } from './grade.js';
import { paredesDe, luzesDe, casasVisiveis, casasDaArea } from './visao.js';

export const CORES = ['#f2b84b', '#e26d5c', '#5c9ce2', '#5cc28a', '#c27ee2', '#5cd0d0', '#e27eb4', '#e7e9ee', '#2b2b2b'];
export const CHAOS = {
  papel: ['Papel', '#efe6d2'], grama: ['Grama', '#7d9b54'], pedra: ['Pedra', '#8d8a84'],
  madeira: ['Madeira', '#9b7048'], areia: ['Areia', '#d9c08a'], escuro: ['Masmorra escura', '#34302b'],
};
export const FORMAS = { circulo: 'Círculo', cone: 'Cone', linha: 'Linha', quadrado: 'Quadrado' };
export const DESENHO = { caneta: 'Caneta', parede: 'Parede', porta: 'Porta', abrir: 'Abrir/fechar porta', arm: 'Armadilha', borracha: 'Borracha' };

const PADRAO = { cols: 24, rows: 16, m: 1.5, fundo: '', fundoNome: '', tex: 'papel', nevoa: false, nv: '', des: [], vis: false, visR: 0, tokens: [] };

// Garante o formato novo do mapa (e migra o formato da primeira versão).
export function normalizarMapa(m) {
  const n = { ...PADRAO, ...m };
  n.tokens = (m.tokens || []).map(t => ({
    id: t.id || novoId('t'), nome: t.nome || 'Token', x: t.x ?? t.c ?? 0, y: t.y ?? t.l ?? 0,
    tam: t.tam ?? t.tamanho ?? 1, img: t.img || '', cor: t.cor || CORES[0], cid: t.cid ?? t.personagemId ?? null,
    lado: t.lado || 'neutro', oculto: !!t.oculto, aura: t.aura || null, condicoes: t.condicoes || [], ...(t.dono ? { dono: t.dono } : {}),
    ...(t.pvMax ? { pv: t.pv, pvMax: t.pvMax } : {}), ...(t.ataque ? { ataque: t.ataque, dano: t.dano, defesa: t.defesa, armadura: t.armadura } : {}),
  }));
  if (!Array.isArray(n.des)) n.des = [];
  delete n.tamanhoCasa; delete n.mostrarGrade; delete n.fundoLargura; delete n.fundoAltura;
  return n;
}

export function criarMesa(canvas, op) {
  const ctx = canvas.getContext('2d');
  const C = () => estado.mesa;
  const cam = { x: 0, y: 0, z: 48 };          // z = pixels por casa
  const imgs = new Map();
  const st = {
    modo: 'mover', forma: 'circulo', des: { f: 'parede', cor: '#e26d5c', oc: true },
    pincel: '1', pTam: 1, comoJogador: false,
    sel: new Set(), arr: null, med: null, risco: null, sinais: [], hist: [], box: null,
  };
  let pedido = false;

  // ---------- utilidades ----------
  const tela = () => canvas.getBoundingClientRect();
  const paraCasa = (px, py) => ({ x: (px - cam.x) / cam.z, y: (py - cam.y) / cam.z });
  const casaInt = (p) => ({ x: Math.max(0, Math.min(C().cols - 1, Math.floor(p.x))), y: Math.max(0, Math.min(C().rows - 1, Math.floor(p.y))) });
  const tokens = () => C().tokens;
  const tokenPorId = (id) => tokens().find(t => t.id === id);
  const mestreVendo = () => !st.comoJogador && !op.jogador?.();
  const pode = (t) => !op.podeMexer || op.podeMexer(t);
  const metros = (casas) => (Math.round(casas * (Number(C().m) || 1) * 100) / 100).toLocaleString('pt-BR');
  const textoMed = (casas) => `${casas} ${casas === 1 ? 'casa' : 'casas'} · ${metros(casas)} m`;
  const diagonal = () => op.grade?.().diagonal || '1';

  function imagem(src) {
    if (!src) return null;
    let r = imgs.get(src);
    if (!r) {
      r = { ok: false, el: new Image() };
      r.el.onload = () => { r.ok = true; desenhar(); };
      r.el.src = src;
      imgs.set(src, r);
    }
    return r.ok ? r.el : null;
  }

  // ---------- visão ----------
  // a conta fica guardada até algo mudar: mapas importados têm centenas de paredes
  let visaoPronta = null;
  ouvir(() => { visaoPronta = null; });
  function visao() {
    const c = C();
    if (!c.vis) return null;
    if (visaoPronta?.mesa !== c) visaoPronta = { mesa: c, vis: calcularVisao(c) };
    return visaoPronta.vis;
  }
  function calcularVisao(c) {
    const olhos = tokens().filter(t => t.lado === 'heroi' || t.cid);
    const luzes = tokens().filter(t => t.aura?.luz && t.aura.r > 0).map(t => ({ ...t, r: Number(t.aura.r) })).concat(luzesDe(c.des));
    return casasVisiveis(c, olhos, paredesDe(c.des), Number(c.visR) || 0, luzes);
  }
  const nevoa = () => (C().nevoa ? (C().nv?.length === C().cols * C().rows ? C().nv : '0'.repeat(C().cols * C().rows)) : null);
  function tokenVisivel(t, vis, nv) {
    if (mestreVendo()) return true;
    if (t.oculto) return false;
    const s = t.tam || 1;
    for (let y = t.y; y < t.y + s; y++) for (let x = t.x; x < t.x + s; x++) {
      const i = y * C().cols + x;
      if ((!nv || nv[i] === '1') && (!vis || vis[i])) return true;
    }
    return false;
  }

  // ---------- desenho ----------
  function redimensionar() {
    const r = tela(), dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    desenhar();
  }
  function desenhar() {
    if (pedido) return;
    pedido = true;
    requestAnimationFrame(() => { pedido = false; pintar(); });
  }

  function pintar() {
    const r = tela(), c = C(), z = cam.z;
    ctx.clearRect(0, 0, r.width, r.height);
    ctx.save();
    ctx.translate(cam.x, cam.y);
    const W = c.cols * z, H = c.rows * z;

    // chão e imagem de fundo
    ctx.fillStyle = (CHAOS[c.tex] || CHAOS.papel)[1];
    ctx.fillRect(0, 0, W, H);
    const fundo = imagem(c.fundo);
    if (fundo) ctx.drawImage(fundo, 0, 0, W, H);

    // grade
    ctx.beginPath();
    for (let x = 0; x <= c.cols; x++) { ctx.moveTo(x * z + 0.5, 0); ctx.lineTo(x * z + 0.5, H); }
    for (let y = 0; y <= c.rows; y++) { ctx.moveTo(0, y * z + 0.5); ctx.lineTo(W, y * z + 0.5); }
    ctx.strokeStyle = c.tex === 'escuro' || fundo ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // desenhos (caneta, paredes, portas, armadilhas)
    for (const d of [...c.des, ...(st.risco ? [st.risco] : [])]) pintarDesenho(d, z);

    const vis = visao(), nv = nevoa();

    // auras
    for (const t of tokens()) {
      if (!t.aura || !(t.aura.r > 0) || !tokenVisivel(t, vis, nv)) continue;
      const s = t.tam || 1;
      ctx.beginPath();
      ctx.arc((t.x + s / 2) * z, (t.y + s / 2) * z, (Number(t.aura.r) + s / 2) * z, 0, Math.PI * 2);
      ctx.fillStyle = hexA(t.aura.cor || '#ffd34d', t.aura.luz ? 0.2 : 0.13);
      ctx.fill();
      ctx.setLineDash(t.aura.luz ? [] : [z * 0.25, z * 0.15]);
      ctx.strokeStyle = hexA(t.aura.cor || '#ffd34d', 0.85);
      ctx.lineWidth = Math.max(1, z * 0.06);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // área ou régua em andamento
    if (st.med) pintarMedida(st.med, z);

    // tokens
    for (const t of tokens()) if (tokenVisivel(t, vis, nv)) pintarToken(t, z);

    // escuridão da visão dinâmica e névoa
    pintarEscuro(vis, nv, z);

    // sinais (ping)
    const agora = performance.now();
    st.sinais = st.sinais.filter(s => agora - s.t < 2200);
    for (const s of st.sinais) {
      const k = (agora - s.t) / 2200;
      ctx.beginPath();
      ctx.arc((s.x + 0.5) * z, (s.y + 0.5) * z, z * (0.4 + k * 1.6), 0, Math.PI * 2);
      ctx.strokeStyle = hexA(s.cor || '#f2b84b', 1 - k);
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    if (st.sinais.length) desenhar();

    // caixa de seleção
    if (st.box) {
      const { x0, y0, x1, y1 } = st.box;
      ctx.fillStyle = 'rgba(77,208,255,0.12)'; ctx.strokeStyle = '#4dd0ff'; ctx.lineWidth = 1.5;
      ctx.fillRect(Math.min(x0, x1) * z, Math.min(y0, y1) * z, Math.abs(x1 - x0) * z, Math.abs(y1 - y0) * z);
      ctx.strokeRect(Math.min(x0, x1) * z, Math.min(y0, y1) * z, Math.abs(x1 - x0) * z, Math.abs(y1 - y0) * z);
    }

    // borda do mapa
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, W, H);
    ctx.restore();

    // rótulo de medida ou rota, em pixels de tela
    const rot = rotulo();
    if (rot) {
      ctx.font = 'bold 13px system-ui, sans-serif';
      const w = ctx.measureText(rot.texto).width + 14;
      const px = Math.min(r.width - w - 4, rot.x * z + cam.x + 14), py = Math.max(4, rot.y * z + cam.y - 30);
      ctx.fillStyle = 'rgba(14,16,20,0.92)'; ctx.fillRect(px, py, w, 24);
      ctx.fillStyle = '#ffd88a'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      ctx.fillText(rot.texto, px + 7, py + 12);
    }
  }

  function pintarDesenho(d, z) {
    const p = d.p || [];
    if (d.t === 'arm') {
      if (d.o && !mestreVendo()) return;
      const cx = (p[0] + 0.5) * z, cy = (p[1] + 0.5) * z, r = z * 0.3;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / 3; ctx[i ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a)); }
      ctx.closePath();
      ctx.fillStyle = d.o ? 'rgba(226,109,92,0.45)' : '#e26d5c'; ctx.fill();
      ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#000'; ctx.font = `bold ${Math.round(z * 0.3)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('!', cx, cy + z * 0.04);
      return;
    }
    if (d.t === 'luz') { // luz que veio com o mapa: só o mestre vê o ponto
      if (!mestreVendo()) return;
      ctx.beginPath(); ctx.arc(p[0] * z, p[1] * z, Math.max(3, z * 0.12), 0, Math.PI * 2);
      ctx.fillStyle = d.cor || '#ffd34d'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.stroke();
      return;
    }
    if (p.length < 4) return;
    // parede importada: a imagem já a mostra, então o jogador não vê a linha e o mestre vê um traço fino
    const importada = d.t === 'parede' && d.i && C().fundo;
    if (importada && !mestreVendo()) return;
    ctx.beginPath();
    ctx.moveTo(p[0] * z, p[1] * z);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * z, p[i + 1] * z);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (d.t === 'caneta') { ctx.strokeStyle = d.cor || '#e26d5c'; ctx.lineWidth = Math.max(2, z * 0.07); ctx.stroke(); }
    else if (importada) { ctx.strokeStyle = 'rgba(242,184,75,0.85)'; ctx.lineWidth = Math.max(1.5, z * 0.05); ctx.stroke(); }
    else if (d.t === 'parede') { ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = Math.max(3, z * 0.14); ctx.stroke(); ctx.strokeStyle = '#8d8a84'; ctx.lineWidth = Math.max(1, z * 0.06); ctx.stroke(); }
    else if (d.t === 'porta') {
      ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = Math.max(4, z * 0.18); ctx.stroke();
      ctx.strokeStyle = d.ab ? '#5cc28a' : '#b07a3e'; ctx.lineWidth = Math.max(2, z * 0.1);
      if (d.ab) ctx.setLineDash([z * 0.12, z * 0.12]);
      ctx.stroke(); ctx.setLineDash([]);
    }
  }

  function pintarToken(t, z) {
    const s = t.tam || 1;
    let x = t.x, y = t.y;
    if (st.arr?.tipo === 'token' && st.arr.ids.includes(t.id)) { x += st.arr.dx; y += st.arr.dy; }
    const cx = (x + s / 2) * z, cy = (y + s / 2) * z, r = (s * z) / 2 - Math.max(2, z * 0.06);
    ctx.save();
    if (t.oculto) ctx.globalAlpha = 0.5;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    const im = imagem(t.img);
    if (im) {
      ctx.save(); ctx.clip();
      ctx.fillStyle = '#f3ede3'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      // recorta a imagem no quadrado central (retratos: puxa para cima, onde fica o rosto)
      const lado = Math.min(im.width, im.height), sx = (im.width - lado) / 2, sy = im.height > im.width ? (im.height - lado) * 0.2 : (im.height - lado) / 2;
      ctx.drawImage(im, sx, sy, lado, lado, cx - r, cy - r, r * 2, r * 2);
      ctx.restore();
    } else {
      ctx.fillStyle = t.cor; ctx.fill();
      ctx.fillStyle = luminancia(t.cor) > 0.5 ? '#111' : '#fff';
      ctx.font = `bold ${Math.round(r * 0.8)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(iniciais(t.nome), cx, cy + 1);
    }
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(2, z * 0.08);
    ctx.strokeStyle = st.sel.has(t.id) ? '#4dd0ff' : (t.cor || '#000');
    ctx.stroke();
    if (st.sel.has(t.id)) { ctx.beginPath(); ctx.arc(cx, cy, r + 4, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(77,208,255,0.5)'; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.restore();

    // barra de vida
    const barra = op.barraDoToken?.(t);
    if (barra && barra.max > 0) {
      const w = s * z * 0.8, frac = Math.max(0, Math.min(1, barra.atual / barra.max));
      const bx = cx - w / 2, by = (y + s) * z - z * 0.14;
      ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(bx - 1, by - 1, w + 2, Math.max(4, z * 0.1) + 2);
      ctx.fillStyle = frac > 0.5 ? '#5cc28a' : frac > 0.25 ? '#e2b05c' : '#e26d5c';
      ctx.fillRect(bx, by, w * frac, Math.max(4, z * 0.1));
    }
    // condições
    const conds = op.condicoesDoToken?.(t) || [];
    conds.slice(0, 4).forEach((c, i) => {
      ctx.beginPath(); ctx.arc((x + s) * z - z * 0.14, y * z + z * 0.14 + i * z * 0.2, Math.max(4, z * 0.09), 0, Math.PI * 2);
      ctx.fillStyle = c.cor || '#f2b84b'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
    });
    // nome
    if (z >= 26) {
      ctx.font = `${Math.max(10, Math.min(13, z * 0.24))}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      const w = ctx.measureText(t.nome).width + 8;
      ctx.fillStyle = 'rgba(14,16,20,0.8)'; ctx.fillRect(cx - w / 2, (y + s) * z + 1, w, 15);
      ctx.fillStyle = '#e7e9ee'; ctx.fillText(t.nome, cx, (y + s) * z + 2);
    }
  }

  function pintarMedida(m, z) {
    if (m.tipo === 'regua') {
      ctx.strokeStyle = '#f2b84b'; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo((m.x0 + 0.5) * z, (m.y0 + 0.5) * z); ctx.lineTo((m.x1 + 0.5) * z, (m.y1 + 0.5) * z); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#f2b84b';
      for (const [px, py] of [[m.x0, m.y0], [m.x1, m.y1]]) { ctx.beginPath(); ctx.arc((px + 0.5) * z, (py + 0.5) * z, 5, 0, Math.PI * 2); ctx.fill(); }
      return;
    }
    const { set } = casasDaArea(m, C());
    ctx.fillStyle = 'rgba(242,184,75,0.32)'; ctx.strokeStyle = 'rgba(242,184,75,0.9)'; ctx.lineWidth = 1;
    for (const k of set) { const [x, y] = k.split(',').map(Number); ctx.fillRect(x * z, y * z, z, z); ctx.strokeRect(x * z + 0.5, y * z + 0.5, z - 1, z - 1); }
    ctx.fillStyle = '#f2b84b'; ctx.beginPath(); ctx.arc((m.x0 + 0.5) * z, (m.y0 + 0.5) * z, 5, 0, Math.PI * 2); ctx.fill();
  }

  function pintarEscuro(vis, nv, z) {
    if (!vis && !nv) return;
    const c = C(), mestre = mestreVendo();
    for (let y = 0; y < c.rows; y++) for (let x = 0; x < c.cols; x++) {
      const i = y * c.cols + x;
      const semNevoa = !nv || nv[i] === '1', visto = !vis || vis[i];
      if (semNevoa && visto) continue;
      // mestre vê através, com sombra; jogador não vê nada
      ctx.fillStyle = mestre ? (semNevoa ? 'rgba(0,0,0,0.25)' : 'rgba(10,10,20,0.5)') : (semNevoa ? 'rgba(0,0,0,0.82)' : '#0b0c10');
      ctx.fillRect(x * z, y * z, z + 0.5, z + 0.5);
    }
  }

  function rotulo() {
    const m = st.med;
    if (m) {
      if (m.tipo === 'regua') return { x: m.x1 + 1, y: m.y1, texto: textoMed(distanciaCasas(m.x1 - m.x0, m.y1 - m.y0, diagonal())) };
      const { L, set } = casasDaArea(m, C());
      const alvos = tokens().filter(t => { const s = t.tam || 1; for (let y = t.y; y < t.y + s; y++) for (let x = t.x; x < t.x + s; x++) if (set.has(x + ',' + y)) return true; return false; });
      return { x: m.x1 + 1, y: m.y1, texto: `${FORMAS[m.forma]} de ${textoMed(L)}${alvos.length ? ' · ' + alvos.map(t => t.nome).join(', ') : ''}` };
    }
    if (st.arr?.tipo === 'token' && (st.arr.dx || st.arr.dy)) {
      const t = tokenPorId(st.arr.ids[0]);
      return { x: t.x + st.arr.dx + (t.tam || 1), y: t.y + st.arr.dy, texto: textoMed(distanciaCasas(st.arr.dx, st.arr.dy, diagonal())) };
    }
    return null;
  }

  // ---------- interação ----------
  const ponto = (e) => { const r = tela(); return { px: e.clientX - r.left, py: e.clientY - r.top }; };

  function tokenEm(f) {
    const vis = visao(), nv = nevoa();
    for (let i = tokens().length - 1; i >= 0; i--) {
      const t = tokens()[i], s = t.tam || 1;
      if (f.x >= t.x && f.x < t.x + s && f.y >= t.y && f.y < t.y + s && tokenVisivel(t, vis, nv)) return t;
    }
    return null;
  }

  const ponteiros = new Map();
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    ponteiros.set(e.pointerId, ponto(e));
    if (ponteiros.size === 2) { // pinça para zoom no celular
      const [a, b] = [...ponteiros.values()];
      st.arr = { tipo: 'pinca', d: Math.hypot(a.px - b.px, a.py - b.py), z: cam.z, cx: (a.px + b.px) / 2, cy: (a.py + b.py) / 2, camx: cam.x, camy: cam.y };
      st.med = null; st.box = null;
      return;
    }
    const { px, py } = ponto(e), f = paraCasa(px, py), p = casaInt(f);
    if (e.button === 1 || (e.button === 0 && e.altKey) || e.button === 2) {
      if (e.button === 2) { sinal(p.x, p.y); return; }
      st.arr = { tipo: 'pan', px, py, cx: cam.x, cy: cam.y }; return;
    }
    const M = st.modo;
    if (M === 'alvo') { const t = tokenEm(f); if (t) op.aoEscolherAlvo?.(t); else op.avisar?.('Toque num token para escolher o alvo'); return; }
    if (M === 'sinal') { sinal(p.x, p.y); return; }
    if (M === 'regua' || M === 'area') { st.med = { tipo: M, forma: st.forma, x0: p.x, y0: p.y, x1: p.x, y1: p.y }; st.arr = { tipo: 'med' }; desenhar(); return; }
    if (M === 'desenho') { desenhoInicio(f, p); return; }
    if (M === 'nevoa') {
      const nv = nevoa(); if (!nv) { op.avisar?.('Ligue a névoa em "Montar o mapa" primeiro'); return; }
      st.arr = { tipo: 'nevoa', a: nv.split('') }; pintarNevoa(p); return;
    }
    if (M === 'selec') { st.box = { x0: f.x, y0: f.y, x1: f.x, y1: f.y }; st.arr = { tipo: 'box' }; return; }
    // mover
    const t = tokenEm(f);
    if (t) {
      if (e.shiftKey || e.ctrlKey || e.metaKey) { st.sel.has(t.id) ? st.sel.delete(t.id) : st.sel.add(t.id); avisarSel(); desenhar(); return; }
      if (!st.sel.has(t.id)) { st.sel = new Set([t.id]); avisarSel(); }
      if (!pode(t)) { desenhar(); return; }
      st.arr = { tipo: 'token', ids: [...st.sel].filter(id => pode(tokenPorId(id))), fx: f.x, fy: f.y, dx: 0, dy: 0 };
    } else {
      if (st.sel.size) { st.sel.clear(); avisarSel(); }
      if (e.pointerType === 'mouse' && e.shiftKey) { st.box = { x0: f.x, y0: f.y, x1: f.x, y1: f.y }; st.arr = { tipo: 'box' }; }
      else st.arr = { tipo: 'pan', px, py, cx: cam.x, cy: cam.y, toque: e.pointerType !== 'mouse', t: setTimeout(() => { if (st.arr?.tipo === 'pan' && !st.arr.moveu) { sinal(p.x, p.y); st.arr = null; } }, 600) };
    }
    desenhar();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!ponteiros.has(e.pointerId)) return;
    ponteiros.set(e.pointerId, ponto(e));
    const a = st.arr; if (!a) return;
    const { px, py } = ponto(e), f = paraCasa(px, py), p = casaInt(f);
    if (a.tipo === 'pinca' && ponteiros.size === 2) {
      const [u, v] = [...ponteiros.values()];
      const d = Math.hypot(u.px - v.px, u.py - v.py), nz = Math.max(14, Math.min(160, a.z * d / a.d));
      cam.x = a.cx - (a.cx - a.camx) * nz / a.z; cam.y = a.cy - (a.cy - a.camy) * nz / a.z; cam.z = nz;
    } else if (a.tipo === 'pan') {
      if (Math.abs(px - a.px) + Math.abs(py - a.py) > 6) { a.moveu = true; clearTimeout(a.t); }
      cam.x = a.cx + (px - a.px); cam.y = a.cy + (py - a.py);
    } else if (a.tipo === 'token') {
      a.dx = Math.round(f.x - a.fx); a.dy = Math.round(f.y - a.fy);
      // não deixa sair do mapa
      for (const id of a.ids) { const t = tokenPorId(id), s = t.tam || 1;
        a.dx = Math.max(-t.x, Math.min(C().cols - s - t.x, a.dx)); a.dy = Math.max(-t.y, Math.min(C().rows - s - t.y, a.dy)); }
    } else if (a.tipo === 'med') { st.med.x1 = p.x; st.med.y1 = p.y; }
    else if (a.tipo === 'box') { st.box.x1 = f.x; st.box.y1 = f.y; }
    else if (a.tipo === 'nevoa') pintarNevoa(p);
    else if (a.tipo === 'risco') desenhoMove(f, p);
    desenhar();
  });

  function soltar(e) {
    ponteiros.delete(e.pointerId);
    const a = st.arr; st.arr = null;
    if (!a) return;
    clearTimeout(a.t);
    if (a.tipo === 'token' && (a.dx || a.dy)) {
      st.hist.push(a.ids.map(id => { const t = tokenPorId(id); return [id, t.x, t.y]; }));
      if (st.hist.length > 30) st.hist.shift();
      for (const id of a.ids) { const t = tokenPorId(id); t.x += a.dx; t.y += a.dy; }
      mudou('mesa');
      op.aoMover?.(a.ids.map(tokenPorId));
    }
    if (a.tipo === 'med') {
      const m = st.med;
      setTimeout(() => { if (st.med === m) { st.med = null; desenhar(); } }, m.tipo === 'area' ? 6000 : 2000);
    }
    if (a.tipo === 'box') {
      const b = st.box; st.box = null;
      const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
      const vis = visao(), nv = nevoa();
      st.sel = new Set(tokens().filter(t => tokenVisivel(t, vis, nv) && t.x + (t.tam || 1) > x0 && t.x < x1 && t.y + (t.tam || 1) > y0 && t.y < y1).map(t => t.id));
      avisarSel();
    }
    if (a.tipo === 'nevoa') { C().nv = a.a.join(''); mudou('mesa'); }
    if (a.tipo === 'risco') desenhoFim();
    desenhar();
  }
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('dblclick', (e) => {
    const { px, py } = ponto(e), t = tokenEm(paraCasa(px, py));
    if (t) op.abrirToken?.(t);
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const { px, py } = ponto(e);
    const nz = Math.max(14, Math.min(160, cam.z * Math.exp(-e.deltaY * 0.0015)));
    cam.x = px - (px - cam.x) * nz / cam.z; cam.y = py - (py - cam.y) * nz / cam.z; cam.z = nz;
    desenhar();
  }, { passive: false });

  // ---------- névoa ----------
  function pintarNevoa(p) {
    const a = st.arr.a, c = C(), h = Math.floor(st.pTam / 2);
    for (let y = p.y - h; y <= p.y + h; y++) for (let x = p.x - h; x <= p.x + h; x++) {
      if (x < 0 || y < 0 || x >= c.cols || y >= c.rows) continue;
      a[y * c.cols + x] = st.pincel;
    }
    c.nv = a.join('');
  }

  // ---------- desenho ----------
  const r1 = (v) => Math.round(v * 10) / 10;
  function desenhoInicio(f, p) {
    const D = st.des, L = C().des;
    if (D.f === 'arm') {
      const i = L.findIndex(d => d.t === 'arm' && d.p[0] === p.x && d.p[1] === p.y);
      if (i >= 0) L.splice(i, 1); else L.push({ t: 'arm', p: [p.x, p.y], o: !!D.oc });
      mudou('mesa'); return;
    }
    if (D.f === 'abrir' || D.f === 'borracha') {
      let melhor = -1, bd = D.f === 'abrir' ? 0.7 : 0.6;
      L.forEach((d, i) => {
        if (D.f === 'abrir' && d.t !== 'porta') return;
        const q = d.p || [];
        if (d.t === 'arm') { const dd = Math.hypot(q[0] + 0.5 - f.x, q[1] + 0.5 - f.y); if (dd < bd) { bd = dd; melhor = i; } return; }
        if (d.t === 'luz') { const dd = Math.hypot(q[0] - f.x, q[1] - f.y); if (dd < bd) { bd = dd; melhor = i; } return; }
        for (let k = 0; k + 3 < q.length; k += 2) {
          const dd = distSeg(f.x, f.y, q[k], q[k + 1], q[k + 2], q[k + 3]);
          if (dd < bd) { bd = dd; melhor = i; }
        }
      });
      if (melhor < 0) { op.avisar?.(D.f === 'abrir' ? 'Toque mais perto de uma porta' : 'Nada para apagar aqui'); return; }
      if (D.f === 'abrir') L[melhor].ab = !L[melhor].ab; else L.splice(melhor, 1);
      mudou('mesa'); return;
    }
    if (D.f === 'caneta') st.risco = { t: 'caneta', cor: D.cor, p: [r1(f.x), r1(f.y)] };
    else st.risco = { t: D.f, p: [Math.round(f.x), Math.round(f.y), Math.round(f.x), Math.round(f.y)] };
    st.arr = { tipo: 'risco' };
  }
  function desenhoMove(f) {
    const r = st.risco;
    if (r.t === 'caneta') {
      const n = r.p.length;
      if (Math.hypot(f.x - r.p[n - 2], f.y - r.p[n - 1]) > 0.12) r.p.push(r1(f.x), r1(f.y));
    } else {
      // paredes e portas encaixam nas linhas da grade, retas ou em 45°
      let x = Math.round(f.x), y = Math.round(f.y);
      const dx = x - r.p[0], dy = y - r.p[1];
      if (Math.abs(dx) > 2 * Math.abs(dy)) y = r.p[1]; else if (Math.abs(dy) > 2 * Math.abs(dx)) x = r.p[0];
      r.p[2] = x; r.p[3] = y;
    }
  }
  function desenhoFim() {
    const r = st.risco; st.risco = null;
    if (!r) return;
    if (r.t === 'caneta' ? r.p.length < 4 : (r.p[0] === r.p[2] && r.p[1] === r.p[3])) return;
    if (r.t === 'caneta' && r.p.length === 2) r.p.push(r.p[0] + 0.01, r.p[1]);
    C().des.push(r);
    let pts = C().des.reduce((s, d) => s + (d.p || []).length, 0);
    // desenho demais: saem os riscos de caneta mais antigos, nunca paredes, portas ou luzes
    while (pts > 12000) {
      const i = C().des.findIndex(d => d.t === 'caneta' && d !== r);
      if (i < 0) break;
      pts -= C().des.splice(i, 1)[0].p.length;
    }
    mudou('mesa');
  }

  // ---------- ações ----------
  function sinal(x, y, cor, remoto) { st.sinais.push({ x, y, cor, t: performance.now() }); desenhar(); if (!remoto) op.aoSinal?.(x, y); }
  function avisarSel() { op.aoSelecionar?.([...st.sel].map(tokenPorId).filter(Boolean)); }

  // procura uma casa livre perto da borda (heróis à esquerda, inimigos à direita)
  function casaLivre(lado, tam = 1) {
    const c = C();
    const ocupada = (x, y) => tokens().some(t => x < t.x + (t.tam || 1) && x + tam > t.x && y < t.y + (t.tam || 1) && y + tam > t.y);
    const meio = Math.floor((c.rows - tam) / 2);
    const colunas = [];
    if (lado === 'inimigo') for (let x = c.cols - tam - 1; x >= 0; x--) colunas.push(x);
    else if (lado === 'heroi') for (let x = 1; x <= c.cols - tam; x++) colunas.push(x);
    else { const m = Math.floor((c.cols - tam) / 2); for (let d = 0; d < c.cols; d++) { if (m + d <= c.cols - tam) colunas.push(m + d); if (d && m - d >= 0) colunas.push(m - d); } }
    for (const x of colunas) for (let d = 0; d < c.rows; d++) for (const y of [meio + d, meio - d]) {
      if (y >= 0 && y <= c.rows - tam && !ocupada(x, y)) return { x, y };
    }
    return { x: 0, y: 0 };
  }

  function adicionarToken(dados) {
    const tam = dados.tam || 1;
    const pos = dados.x === undefined ? casaLivre(dados.lado, tam) : { x: dados.x, y: dados.y };
    const t = {
      id: novoId('t'), nome: 'Token', img: '', cor: dados.lado === 'inimigo' ? '#e26d5c' : dados.lado === 'heroi' ? '#5c9ce2' : '#f2b84b',
      tam, lado: 'neutro', cid: null, oculto: false, aura: null, condicoes: [], ...dados, ...pos,
    };
    tokens().push(t);
    mudou('mesa');
    return t;
  }
  function removerTokens(ids) {
    ids = ids.filter(id => { const t = tokenPorId(id); return t && pode(t); });
    const s = new Set(ids);
    C().tokens = tokens().filter(t => !s.has(t.id));
    ids.forEach(id => st.sel.delete(id));
    avisarSel();
    mudou('mesa');
  }
  function moverSelecionados(dx, dy) {
    const L = [...st.sel].map(tokenPorId).filter(t => t && pode(t));
    if (!L.length) return;
    for (const t of L) { const s = t.tam || 1; dx = Math.max(-t.x, Math.min(C().cols - s - t.x, dx)); dy = Math.max(-t.y, Math.min(C().rows - s - t.y, dy)); }
    if (!dx && !dy) return;
    st.hist.push(L.map(t => [t.id, t.x, t.y]));
    L.forEach(t => { t.x += dx; t.y += dy; });
    mudou('mesa');
  }
  function desfazer() {
    const h = st.hist.pop();
    if (!h) return false;
    for (const [id, x, y] of h) { const t = tokenPorId(id); if (t) { t.x = x; t.y = y; } }
    mudou('mesa');
    return true;
  }
  function enquadrar() {
    const r = tela(), c = C();
    cam.z = Math.max(14, Math.min(120, Math.min((r.width - 40) / c.cols, (r.height - 40) / c.rows)));
    cam.x = (r.width - c.cols * cam.z) / 2; cam.y = (r.height - c.rows * cam.z) / 2;
    desenhar();
  }
  function zoom(dir) {
    const r = tela(), px = r.width / 2, py = r.height / 2, nz = Math.max(14, Math.min(160, cam.z * (dir > 0 ? 1.25 : 0.8)));
    cam.x = px - (px - cam.x) * nz / cam.z; cam.y = py - (py - cam.y) * nz / cam.z; cam.z = nz;
    desenhar();
  }

  new ResizeObserver(redimensionar).observe(canvas);
  requestAnimationFrame(enquadrar);

  return {
    st, desenhar, adicionarToken, removerTokens, moverSelecionados, desfazer, enquadrar, zoom, sinal, casaLivre,
    setModo(m) { st.modo = m; st.med = null; canvas.style.cursor = m === 'mover' ? 'default' : 'crosshair'; desenhar(); },
    selecionar(ids) { st.sel = new Set(ids); avisarSel(); desenhar(); },
    get selecionados() { return [...st.sel].map(tokenPorId).filter(Boolean); },
  };
}

function distSeg(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
  const t = L2 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / L2)) : 0;
  return Math.hypot(ax + vx * t - px, ay + vy * t - py);
}
function iniciais(nome) {
  const p = String(nome || '?').trim().split(/\s+/);
  return ((p[0]?.[0] || '?') + (p[1]?.[0] || '')).toUpperCase();
}
function hexA(hex, a) {
  const h = hex.replace('#', ''), n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function luminancia(hex) {
  const h = (hex || '#000').replace('#', ''), n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
