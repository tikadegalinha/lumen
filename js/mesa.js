// Lumen: o mapa (canvas) com grade, tokens, zoom, arrastar e régua.
import { estado, mudou, novoId } from './store.js';
import { distanciaCasas, casaDoPonto, textoDistancia } from './grade.js';

const CORES = ['#e26d5c', '#5c9ce2', '#5cc28a', '#c27ee2', '#e2b05c', '#5cd0d0', '#e27eb4', '#a3a3a3'];

export function criarMesa(canvas, opcoes) {
  const ctx = canvas.getContext('2d');
  const cam = { x: 0, y: 0, zoom: 1 };
  let ferramenta = 'mover';
  let selecionado = null;
  let arraste = null;      // { tipo: 'token'|'pan'|'regua', ... }
  let regua = null;        // { de: {c,l}, ate: {c,l} }
  let imagemFundo = null;
  let pedido = false;

  const tam = () => estado.mesa.tamanhoCasa;
  const mundo = (px, py) => ({ x: (px - cam.x) / cam.zoom, y: (py - cam.y) / cam.zoom });

  function redimensionar() {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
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
    const r = canvas.getBoundingClientRect();
    ctx.save();
    ctx.clearRect(0, 0, r.width, r.height);
    ctx.translate(cam.x, cam.y);
    ctx.scale(cam.zoom, cam.zoom);
    const t = tam();

    if (imagemFundo) ctx.drawImage(imagemFundo, 0, 0, estado.mesa.fundoLargura, estado.mesa.fundoAltura);

    if (estado.mesa.mostrarGrade) {
      const a = mundo(0, 0), b = mundo(r.width, r.height);
      const c0 = Math.floor(a.x / t), c1 = Math.ceil(b.x / t);
      const l0 = Math.floor(a.y / t), l1 = Math.ceil(b.y / t);
      ctx.beginPath();
      for (let c = c0; c <= c1; c++) { ctx.moveTo(c * t, l0 * t); ctx.lineTo(c * t, l1 * t); }
      for (let l = l0; l <= l1; l++) { ctx.moveTo(c0 * t, l * t); ctx.lineTo(c1 * t, l * t); }
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.lineWidth = 1 / cam.zoom;
      ctx.stroke();
    }

    for (const tk of estado.mesa.tokens) desenharToken(tk, t);

    if (regua) desenharRegua(t);
    ctx.restore();
  }

  function desenharToken(tk, t) {
    const n = tk.tamanho || 1;
    let x = tk.c * t, y = tk.l * t;
    if (arraste?.tipo === 'token' && arraste.id === tk.id) { x = arraste.x - arraste.offX; y = arraste.y - arraste.offY; }
    const raio = (n * t) / 2 - 4;
    const cx = x + (n * t) / 2, cy = y + (n * t) / 2;

    ctx.beginPath();
    ctx.arc(cx, cy, raio, 0, Math.PI * 2);
    ctx.fillStyle = tk.cor;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = selecionado === tk.id ? '#f2b84b' : 'rgba(0,0,0,0.5)';
    ctx.stroke();

    ctx.fillStyle = '#111';
    ctx.font = `bold ${Math.round(raio * 0.8)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(iniciais(tk.nome), cx, cy + 1);

    ctx.font = '12px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    const largura = ctx.measureText(tk.nome).width + 8;
    ctx.fillStyle = 'rgba(14,16,20,0.8)';
    ctx.fillRect(cx - largura / 2, y + n * t - 2, largura, 16);
    ctx.fillStyle = '#e7e9ee';
    ctx.fillText(tk.nome, cx, y + n * t);

    const barra = opcoes.barraDoToken?.(tk);
    if (barra && barra.max > 0) {
      const w = n * t - 12, frac = Math.max(0, Math.min(1, barra.atual / barra.max));
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x + 6, y + 2, w, 5);
      ctx.fillStyle = frac > 0.5 ? '#5cc28a' : frac > 0.25 ? '#e2b05c' : '#e26d5c';
      ctx.fillRect(x + 6, y + 2, w * frac, 5);
    }
    if (tk.condicoes?.length) {
      ctx.fillStyle = '#f2b84b';
      ctx.beginPath(); ctx.arc(x + n * t - 8, y + 10, 6, 0, Math.PI * 2); ctx.fill();
    }
  }

  function desenharRegua(t) {
    const { de, ate } = regua;
    const ax = (de.c + 0.5) * t, ay = (de.l + 0.5) * t, bx = (ate.c + 0.5) * t, by = (ate.l + 0.5) * t;
    ctx.strokeStyle = '#f2b84b'; ctx.lineWidth = 3 / cam.zoom; ctx.setLineDash([8 / cam.zoom, 6 / cam.zoom]);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#f2b84b';
    for (const [px, py] of [[ax, ay], [bx, by]]) { ctx.beginPath(); ctx.arc(px, py, 5 / cam.zoom, 0, Math.PI * 2); ctx.fill(); }
    const casas = distanciaCasas(ate.c - de.c, ate.l - de.l, opcoes.grade().diagonal);
    const texto = textoDistancia(casas, opcoes.grade());
    ctx.font = `bold ${14 / cam.zoom}px system-ui, sans-serif`;
    const w = ctx.measureText(texto).width + 12 / cam.zoom;
    ctx.fillStyle = 'rgba(14,16,20,0.9)';
    ctx.fillRect(bx + 10 / cam.zoom, by - 24 / cam.zoom, w, 22 / cam.zoom);
    ctx.fillStyle = '#ffd88a'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(texto, bx + 16 / cam.zoom, by - 13 / cam.zoom);
  }

  function tokenEm(x, y) {
    const t = tam();
    for (let i = estado.mesa.tokens.length - 1; i >= 0; i--) {
      const tk = estado.mesa.tokens[i], n = tk.tamanho || 1;
      if (x >= tk.c * t && x < (tk.c + n) * t && y >= tk.l * t && y < (tk.l + n) * t) return tk;
    }
    return null;
  }

  function ponteiro(e) {
    const r = canvas.getBoundingClientRect();
    return { px: e.clientX - r.left, py: e.clientY - r.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const { px, py } = ponteiro(e);
    const m = mundo(px, py);
    const t = tam();
    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey)) {
      arraste = { tipo: 'pan', px, py, cx: cam.x, cy: cam.y }; return;
    }
    if (ferramenta === 'regua') {
      const casa = casaDoPonto(m.x, m.y, t);
      regua = { de: casa, ate: casa }; arraste = { tipo: 'regua' }; desenhar(); return;
    }
    if (ferramenta === 'token') {
      const casa = casaDoPonto(m.x, m.y, t);
      const tk = adicionarToken({ c: casa.c, l: casa.l });
      selecionar(tk.id);
      return;
    }
    const tk = tokenEm(m.x, m.y);
    if (tk) {
      selecionar(tk.id);
      arraste = { tipo: 'token', id: tk.id, x: m.x, y: m.y, offX: m.x - tk.c * t, offY: m.y - tk.l * t, moveu: false };
    } else {
      selecionar(null);
      arraste = { tipo: 'pan', px, py, cx: cam.x, cy: cam.y };
    }
    desenhar();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!arraste) return;
    const { px, py } = ponteiro(e);
    const m = mundo(px, py);
    if (arraste.tipo === 'pan') { cam.x = arraste.cx + (px - arraste.px); cam.y = arraste.cy + (py - arraste.py); }
    else if (arraste.tipo === 'token') { arraste.x = m.x; arraste.y = m.y; arraste.moveu = true; }
    else if (arraste.tipo === 'regua') regua.ate = casaDoPonto(m.x, m.y, tam());
    desenhar();
  });

  const soltar = () => {
    if (arraste?.tipo === 'token' && arraste.moveu) {
      const tk = estado.mesa.tokens.find(x => x.id === arraste.id);
      const t = tam();
      if (tk) {
        tk.c = Math.round((arraste.x - arraste.offX) / t);
        tk.l = Math.round((arraste.y - arraste.offY) / t);
        mudou('mesa');
      }
    }
    if (arraste?.tipo === 'regua') {
      // a régua some 1,5 s depois de soltar
      const atual = regua;
      setTimeout(() => { if (regua === atual) { regua = null; desenhar(); } }, 1500);
    }
    arraste = null;
    desenhar();
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('dblclick', (e) => {
    const { px, py } = ponteiro(e);
    const m = mundo(px, py);
    const tk = tokenEm(m.x, m.y);
    if (tk) opcoes.abrirToken?.(tk);
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const { px, py } = ponteiro(e);
    const antes = mundo(px, py);
    const fator = Math.exp(-e.deltaY * 0.0015);
    cam.zoom = Math.min(4, Math.max(0.2, cam.zoom * fator));
    cam.x = px - antes.x * cam.zoom;
    cam.y = py - antes.y * cam.zoom;
    desenhar();
  }, { passive: false });

  function selecionar(id) {
    selecionado = id;
    opcoes.aoSelecionar?.(id ? estado.mesa.tokens.find(x => x.id === id) : null);
    desenhar();
  }

  function adicionarToken(dados) {
    const n = estado.mesa.tokens.length;
    const tk = {
      id: novoId('t'), nome: `Token ${n + 1}`, cor: CORES[n % CORES.length], tamanho: 1,
      c: 0, l: 0, personagemId: null, condicoes: [], ...dados,
    };
    estado.mesa.tokens.push(tk);
    mudou('mesa');
    return tk;
  }

  function removerToken(id) {
    estado.mesa.tokens = estado.mesa.tokens.filter(x => x.id !== id);
    if (selecionado === id) selecionar(null);
    mudou('mesa');
  }

  function carregarFundo() {
    if (!estado.mesa.fundo) { imagemFundo = null; desenhar(); return; }
    const img = new Image();
    img.onload = () => { imagemFundo = img; desenhar(); };
    img.src = estado.mesa.fundo;
  }

  function centralizar() {
    const r = canvas.getBoundingClientRect();
    cam.zoom = 1;
    cam.x = r.width / 2 - 5 * tam();
    cam.y = r.height / 2 - 4 * tam();
    desenhar();
  }

  // Centro da tela, em casas (para colocar tokens do compêndio).
  function casaNoCentro() {
    const r = canvas.getBoundingClientRect();
    const m = mundo(r.width / 2, r.height / 2);
    return casaDoPonto(m.x, m.y, tam());
  }

  new ResizeObserver(redimensionar).observe(canvas);
  carregarFundo();
  centralizar();

  return {
    desenhar, adicionarToken, removerToken, selecionar, carregarFundo, centralizar, casaNoCentro,
    setFerramenta(f) { ferramenta = f; canvas.style.cursor = f === 'mover' ? 'default' : 'crosshair'; },
    get selecionado() { return selecionado; },
  };
}

function iniciais(nome) {
  const partes = String(nome || '?').trim().split(/\s+/);
  return ((partes[0]?.[0] || '?') + (partes[1]?.[0] || '')).toUpperCase();
}
