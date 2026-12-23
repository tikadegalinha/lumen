// Lumen: contas de visão, paredes e áreas, em unidades de casa (sem tela, testável no PC).

// Distância do ponto (ox,oy) na direção (dx,dy) até a primeira parede, em fração do vetor (1 = chegou ao fim).
export function raio(ox, oy, dx, dy, paredes) {
  let melhor = Infinity;
  for (const s of paredes) {
    const ex = s[2] - s[0], ey = s[3] - s[1], den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((s[0] - ox) * ey - (s[1] - oy) * ex) / den;
    const u = ((s[0] - ox) * dy - (s[1] - oy) * dx) / den;
    if (t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && t < melhor) melhor = t;
  }
  return melhor;
}

// Há parede no caminho do ponto até o fim do vetor? Mesma conta de raio(), mas para na primeira parede.
// "ultima" guarda a parede que bloqueou por último: casas vizinhas costumam estar atrás da mesma.
function bloqueado(ox, oy, dx, dy, paredes, ultima) {
  const n = paredes.length;
  for (let k = -1; k < n; k++) {
    const s = paredes[k < 0 ? ultima.i : k];
    if (!s) continue;
    const ex = s[2] - s[0], ey = s[3] - s[1], den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((s[0] - ox) * ey - (s[1] - oy) * ex) / den;
    if (!(t > 1e-9 && t < 1 - 1e-6)) continue;
    const u = ((s[0] - ox) * dy - (s[1] - oy) * dx) / den;
    if (u >= -1e-9 && u <= 1 + 1e-9) { if (k >= 0) ultima.i = k; return true; }
  }
  return false;
}

// Luzes que vieram com o mapa, no mesmo formato das luzes dos tokens.
export function luzesDe(desenhos = []) {
  return desenhos.filter(d => d.t === 'luz' && d.r > 0).map(d => ({ x: d.p[0] - 0.5, y: d.p[1] - 0.5, tam: 1, r: d.r - 0.5 }));
}

// Paredes e portas fechadas viram segmentos que bloqueiam a visão.
export function paredesDe(desenhos = []) {
  const S = [];
  for (const d of desenhos) {
    if ((d.t === 'parede' || (d.t === 'porta' && !d.ab)) && d.p?.length >= 4) S.push([d.p[0], d.p[1], d.p[2], d.p[3]]);
  }
  return S;
}

// Há parede entre o centro de duas casas?
export function paredeEntre(ax, ay, bx, by, paredes) {
  return raio(ax + 0.5, ay + 0.5, bx - ax, by - ay, paredes) < 1 - 1e-6;
}

// Casas que um conjunto de "olhos" enxerga.
// olhos: [{x, y, tam}]; luzes: [{x, y, tam, r}]; escuro: raio de visão no escuro (0 = lugar claro).
export function casasVisiveis(cfg, olhos, paredes, escuro = 0, luzes = []) {
  const { cols, rows } = cfg;
  const vis = new Uint8Array(cols * rows);
  const centro = (t) => [t.x + (t.tam || 1) / 2, t.y + (t.tam || 1) / 2];
  const ultima = { i: 0 }, luz = new Uint8Array(cols * rows); // luz: 0 = não calculada, 1 = iluminada, 2 = escura
  const iluminada = (x, y) => { const i = y * cols + x; return (luz[i] ||= temLuz(x, y) ? 1 : 2) === 1; };
  const temLuz = (x, y) => {
    for (const l of luzes) {
      const [lx, ly] = centro(l);
      if (Math.hypot(x + 0.5 - lx, y + 0.5 - ly) <= l.r + (l.tam || 1) / 2 + 0.01 &&
          !bloqueado(lx, ly, x + 0.5 - lx, y + 0.5 - ly, paredes, ultima)) return true;
    }
    return false;
  };
  for (const o of olhos) {
    const [ox, oy] = centro(o);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (vis[i]) continue;
      // a própria casa do token sempre aparece
      if (x >= o.x && x < o.x + (o.tam || 1) && y >= o.y && y < o.y + (o.tam || 1)) { vis[i] = 1; continue; }
      const dx = x + 0.5 - ox, dy = y + 0.5 - oy;
      const perto = !escuro || Math.hypot(dx, dy) <= escuro + (o.tam || 1) / 2 + 0.01;
      if (!perto && !iluminada(x, y)) continue;
      // vê a casa se enxergar o centro ou um dos cantos (evita sumir casa colada na parede)
      const alvos = [[0.5, 0.5], [0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]];
      if (alvos.some(([ax, ay]) => !bloqueado(ox, oy, x + ax - ox, y + ay - oy, paredes, ultima))) vis[i] = 1;
    }
  }
  return vis;
}

// Casas atingidas por uma área. m: {forma, x0, y0, x1, y1} em casas.
export function casasDaArea(m, cfg) {
  const dx0 = m.x1 - m.x0, dy0 = m.y1 - m.y0, f = m.forma, set = new Set();
  const L = f === 'quadrado' ? Math.max(1, Math.abs(dx0), Math.abs(dy0)) : Math.max(1, Math.round(Math.hypot(dx0, dy0)));
  const h = Math.hypot(dx0, dy0) || 1, ux = dx0 ? dx0 / h : (dy0 ? 0 : 1), uy = dy0 / h;
  for (let y = Math.max(0, m.y0 - L - 1); y <= Math.min(cfg.rows - 1, m.y0 + L + 1); y++) {
    for (let x = Math.max(0, m.x0 - L - 1); x <= Math.min(cfg.cols - 1, m.x0 + L + 1); x++) {
      const dx = x - m.x0, dy = y - m.y0, d = Math.hypot(dx, dy);
      let ok = false;
      if (f === 'circulo') ok = d <= L + 0.01;
      else if (f === 'quadrado') ok = Math.max(Math.abs(dx), Math.abs(dy)) <= L;
      else if (f === 'cone') ok = d > 0 && d <= L + 0.5 && (dx * ux + dy * uy) / d >= 0.7071 - 1e-6;
      else { const t = dx * ux + dy * uy; ok = t > 0 && t <= L + 0.5 && Math.abs(dx * uy - dy * ux) <= 0.5; }
      if (ok) set.add(x + ',' + y);
    }
  }
  return { set, L };
}

// Cobertura entre dois tokens: fração das linhas entre os cantos que passam por parede.
export function cobertura(a, b, paredes) {
  const pts = (t) => { const s = t.tam || 1; return [[t.x + 0.1, t.y + 0.1], [t.x + s - 0.1, t.y + 0.1], [t.x + 0.1, t.y + s - 0.1], [t.x + s - 0.1, t.y + s - 0.1], [t.x + s / 2, t.y + s / 2]]; };
  const A = pts(a), B = pts(b);
  let bloqueadas = 0, total = 0;
  for (const [ax, ay] of A) for (const [bx, by] of B) {
    total++;
    if (raio(ax, ay, bx - ax, by - ay, paredes) < 1 - 1e-6) bloqueadas++;
  }
  const f = bloqueadas / total;
  return f >= 1 ? 'total' : f >= 0.6 ? 'tres_quartos' : f >= 0.2 ? 'meia' : 'nenhuma';
}
