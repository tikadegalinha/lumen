// Lumen: lê mapas no formato Universal VTT (.dd2vtt, .uvtt, .df2vtt), sem tela, testável no PC.
// É um JSON com a imagem em base64 e com paredes, portas e luzes medidas em casas.
// As posições contam a partir da origem do mapa original (map_origin), que muda quando ele é exportado cortado.

export const MAX_CASAS = 100;     // colunas ou linhas
export const MAX_PAREDES = 2500;  // cabe no documento do mapa das mesas online e mantém a visão rápida

const num = (v) => (typeof v === 'number' || typeof v === 'string') && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
const r2 = (v) => Math.round(v * 100) / 100;

// "ffeccd8b" (transparência primeiro) ou "eccd8b" vira "#eccd8b"
function cor(c, padrao = '#ffd34d') {
  const h = String(c ?? '').replace('#', '');
  return /^([0-9a-f]{2})?[0-9a-f]{6}$/i.test(h) ? '#' + h.slice(-6).toLowerCase() : padrao;
}

// Tira os pontos que quase não mudam o traçado (Douglas-Peucker). As pontas nunca saem, para não abrir frestas.
export function simplificar(pts, tol) {
  if (pts.length < 3) return pts;
  const fica = new Uint8Array(pts.length), pilha = [[0, pts.length - 1]];
  fica[0] = fica[pts.length - 1] = 1;
  while (pilha.length) {
    const [a, b] = pilha.pop(), [ax, ay] = pts[a], vx = pts[b][0] - ax, vy = pts[b][1] - ay, L2 = vx * vx + vy * vy;
    let maior = tol, k = -1;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] - ax, py = pts[i][1] - ay, t = L2 ? Math.max(0, Math.min(1, (px * vx + py * vy) / L2)) : 0;
      const d = Math.hypot(px - vx * t, py - vy * t);
      if (d > maior) { maior = d; k = i; }
    }
    if (k > 0) { fica[k] = 1; pilha.push([a, k], [k, b]); }
  }
  return pts.filter((_, i) => fica[i]);
}

// Devolve { cols, rows, imagem, paredes, objetos, portas, luzes, escuro, reduzido }.
// Paredes e objetos: [[x0, y0, x1, y1]]. Lança um erro com texto para o usuário se o arquivo não servir.
export function lerMapaVtt(texto) {
  let d;
  try { d = JSON.parse(String(texto).replace(/^\uFEFF/, '')); } catch { d = null; }
  const R = d?.resolution, W = num(R?.map_size?.x), H = num(R?.map_size?.y);
  if (!(W > 0 && H > 0)) throw new Error('Esse arquivo não é um mapa com paredes. Use um .dd2vtt, .uvtt ou .df2vtt.');
  const cols = Math.max(1, Math.round(W)), rows = Math.max(1, Math.round(H));
  if (cols > MAX_CASAS || rows > MAX_CASAS) throw new Error(`O mapa tem ${cols}×${rows} casas. O limite é ${MAX_CASAS}×${MAX_CASAS}: exporte um pedaço por vez.`);

  // a imagem ocupa o mapa inteiro: se o tamanho não for redondo, as paredes esticam junto com ela
  const ox = num(R.map_origin?.x) ?? 0, oy = num(R.map_origin?.y) ?? 0, kx = cols / W, ky = rows / H;
  const ponto = (p) => { const x = num(p?.x), y = num(p?.y); return x === null || y === null ? null : [(x - ox) * kx, (y - oy) * ky]; };
  const dentro = ([x0, y0, x1, y1]) => Math.max(x0, x1) >= 0 && Math.min(x0, x1) <= cols && Math.max(y0, y1) >= 0 && Math.min(y0, y1) <= rows;
  const lista = (v) => (Array.isArray(v) ? v : []);
  const linhas = (v) => lista(v).map(l => lista(l).map(ponto).filter(Boolean)).filter(l => l.length > 1);
  const segmentos = (L, tol) => {
    const S = new Map();
    for (const l of L) {
      const p = simplificar(l, tol);
      for (let i = 1; i < p.length; i++) {
        const s = [...p[i - 1], ...p[i]].map(r2);
        if ((s[0] === s[2] && s[1] === s[3]) || !dentro(s)) continue;
        const [a, b] = [`${s[0]},${s[1]}`, `${s[2]},${s[3]}`];
        S.set(a < b ? `${a},${b}` : `${b},${a}`, s);
      }
    }
    return [...S.values()];
  };

  // cavernas e objetos redondos vêm com milhares de pontos: simplifica só o necessário
  const LP = linhas(d.line_of_sight), LO = linhas(d.objects_line_of_sight);
  let paredes, objetos;
  for (const tol of [0.02, 0.05, 0.1, 0.2]) {
    paredes = segmentos(LP, tol); objetos = segmentos(LO, tol);
    if (paredes.length + objetos.length <= MAX_PAREDES) break;
  }
  const reduzido = paredes.length + objetos.length > MAX_PAREDES;
  if (reduzido) {
    const maiores = (S, n) => [...S].sort((a, b) => Math.hypot(b[2] - b[0], b[3] - b[1]) - Math.hypot(a[2] - a[0], a[3] - a[1])).slice(0, n);
    paredes = maiores(paredes, MAX_PAREDES);
    objetos = maiores(objetos, MAX_PAREDES - paredes.length);
  }

  // "closed: false" é janela ou vão: deixa ver através, como uma porta aberta
  const portas = lista(d.portals).map(p => {
    const [a, b] = lista(p?.bounds).map(ponto);
    return a && b ? { p: [...a, ...b].map(r2), ab: p.closed === false } : null;
  }).filter(p => p && (p.p[0] !== p.p[2] || p.p[1] !== p.p[3]) && dentro(p.p));

  const luzes = lista(d.lights).map(l => {
    const p = ponto(l?.position), r = num(l?.range);
    return p && r > 0 ? { p: p.map(r2), r: r2(Math.min(r, MAX_CASAS)), cor: cor(l.color) } : null;
  }).filter(l => l && dentro([...l.p, ...l.p]));

  const amb = parseInt(cor(d.environment?.ambient_light, '#ffffff').slice(1), 16);
  const claridade = (0.299 * (amb >> 16) + 0.587 * ((amb >> 8) & 255) + 0.114 * (amb & 255)) / 255;
  const imagem = typeof d.image === 'string' ? d.image.replace(/^data:[^,]*,/, '').replace(/\s+/g, '') : '';
  return { cols, rows, imagem, paredes, objetos, portas, luzes, escuro: luzes.length > 0 && claridade < 0.5, reduzido };
}

// Vira os desenhos do mapa do Lumen. "i" marca o que veio do arquivo: a imagem já mostra as paredes.
export function desenhosDoVtt(m, { objetos = true } = {}) {
  return [
    ...[...m.paredes, ...(objetos ? m.objetos : [])].map(p => ({ t: 'parede', p, i: 1 })),
    ...m.portas.map(({ p, ab }) => ({ t: 'porta', p, i: 1, ...(ab ? { ab: true } : {}) })),
    ...m.luzes.map(({ p, r, cor }) => ({ t: 'luz', p, r, cor, i: 1 })),
  ];
}
