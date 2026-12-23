// Gera os sons do Lumen (pasta sons/). Tudo é composto e sintetizado aqui: nenhuma gravação de terceiros.
//   node scripts/gerar-sons.mjs            gera tudo (precisa do ffmpeg)
//   node scripts/gerar-sons.mjs taverna    gera só os que têm esse id
//
// Músicas e ambientes repetem sem emenda: o que passa do fim continua no começo (escrita circular), e o
// arquivo leva uma sobra de SOBRA segundos de cada lado, porque o MP3 estraga as pontas. js/som.js repete só o miolo.
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';

const TAXA = 44100, SOBRA = 0.25, TAU = Math.PI * 2;
const CATALOGO = JSON.parse(readFileSync(new URL('../sons/sons.json', import.meta.url), 'utf8'));
const DESTINO = new URL('../sons/', import.meta.url);

// ---------- básico ----------
let semente = 1;
const acaso = () => { semente = (semente * 1664525 + 1013904223) >>> 0; return semente / 4294967296; };
const entre = (a, b) => a + (b - a) * acaso();
const ruido = () => acaso() * 2 - 1;
const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function hz(nota) {
  const [, l, ac, o] = nota.match(/^([A-G])([#b]?)(\d)$/);
  return 440 * 2 ** ((SEMI[l] + (ac === '#' ? 1 : ac === 'b' ? -1 : 0) + (Number(o) + 1) * 12 - 69) / 12);
}

class Faixa {
  constructor(seg, circular = true) {
    this.n = Math.round(seg * TAXA); this.circular = circular;
    this.e = new Float32Array(this.n); this.d = new Float32Array(this.n);
  }
  // soma um som (função de amostra i -> valor) a partir de t segundos; pan de -1 a 1
  por(t, dur, f, vol = 1, pan = 0) {
    const ini = Math.round(t * TAXA), n = Math.round(dur * TAXA);
    const ge = vol * Math.cos((pan + 1) * Math.PI / 4), gd = vol * Math.sin((pan + 1) * Math.PI / 4);
    for (let i = 0; i < n; i++) {
      let k = ini + i;
      if (this.circular) k = ((k % this.n) + this.n) % this.n; else if (k >= this.n || k < 0) { f(i / TAXA, i); continue; }
      const v = f(i / TAXA, i);
      this.e[k] += v * ge; this.d[k] += v * gd;
    }
  }
  // passa cada canal por um processo com memória; no circular, dá uma volta antes para a emenda sumir
  filtrar(criar) {
    for (const canal of [this.e, this.d]) {
      const f = criar(canal === this.d);
      if (this.circular) for (let i = 0; i < this.n; i++) f(canal[i], i);
      for (let i = 0; i < this.n; i++) canal[i] = f(canal[i], i);
    }
    return this;
  }
  somar(o, g = 1) { for (let i = 0; i < this.n; i++) { this.e[i] += o.e[i] * g; this.d[i] += o.d[i] * g; } return this; }
}

// filtros (biquad), com corte que pode mudar no tempo
function biquad(tipo, corte, q = 0.707) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, b1, b2, a1, a2;
  const ajustar = (fc) => {
    const w = TAU * Math.min(fc, TAXA * 0.45) / TAXA, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    if (tipo === 'baixa') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
    else if (tipo === 'alta') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
    else { b0 = al; b1 = 0; b2 = -al; }
    b0 /= a0; b1 /= a0; b2 /= a0; a1 = -2 * c / a0; a2 = (1 - al) / a0;
  };
  const movel = typeof corte === 'function'; if (!movel) ajustar(corte);
  return (x, i) => {
    if (movel && i % 32 === 0) ajustar(corte(i / TAXA));
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y; return y;
  };
}
// reverberação (Schroeder/Freeverb)
function salao(f, { tam = 0.84, abafar = 0.35, quanto = 0.25 } = {}) {
  const molhado = new Faixa(f.n / TAXA, f.circular);
  molhado.e.set(f.e); molhado.d.set(f.d);
  molhado.filtrar((direito) => {
    const s = direito ? 23 : 0;
    const pentes = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map(n => ({ b: new Float32Array(n + s), i: 0, m: 0 }));
    const passa = [556, 441, 341, 225].map(n => ({ b: new Float32Array(n + s), i: 0 }));
    return (x) => {
      let y = 0;
      for (const p of pentes) { const v = p.b[p.i]; p.m = v * (1 - abafar) + p.m * abafar; p.b[p.i] = x * 0.03 + p.m * tam; p.i = (p.i + 1) % p.b.length; y += v; }
      for (const p of passa) { const v = p.b[p.i]; p.b[p.i] = y + v * 0.5; p.i = (p.i + 1) % p.b.length; y = v - y; }
      return y;
    };
  });
  return f.somar(molhado, quanto * 4);
}

// ---------- instrumentos ----------
const env = (t, dur, a, r) => Math.min(1, t / a) * Math.min(1, Math.max(0, (dur - t) / r));

// corda dedilhada (Karplus-Strong): alaúde, harpa
function corda(F, t, nota, vol, { pan = 0, brilho = 0.5, sustento = 0.996, dur = 2.5 } = {}) {
  // o filtro da corda já atrasa um pouco: desconta para não desafinar
  const f = hz(nota), per = TAXA / f - (0.5 - brilho * 0.35), n = Math.floor(per), frac = per - n;
  const b = new Float32Array(n + 1); let m = 0;
  for (let i = 0; i <= n; i++) { m += (ruido() - m) * (0.15 + brilho * 0.8); b[i] = m; }
  const media = b.reduce((x, y) => x + y, 0) / b.length; for (let i = 0; i <= n; i++) b[i] -= media;
  let p = 0, ant = 0;
  F.por(t, dur, (s) => {
    const a = b[p], prox = b[(p + 1) % (n + 1)], v = a + (prox - a) * (1 - frac);
    const novo = (v * (0.5 + brilho * 0.35) + ant * (0.5 - brilho * 0.35)) * sustento; ant = v;
    b[p] = novo; p = (p + 1) % (n + 1);
    return v * Math.min(1, (dur - s) / 0.15);
  }, vol, pan);
}
// cordas de arco: serras desafinadas com filtro que abre
function arco(F, t, nota, dur, vol, { pan = 0, ataque = 0.35, solta = 0.5, corte = 1400, vozes = 3 } = {}) {
  const f = hz(nota), fases = Array.from({ length: vozes }, () => acaso()), des = fases.map((_, k) => 1 + (k - (vozes - 1) / 2) * 0.0045);
  const total = dur + solta, lp = biquad('baixa', corte), vib = acaso() * 6;
  F.por(t, total, (s, i) => {
    let y = 0;
    for (let k = 0; k < vozes; k++) { fases[k] = (fases[k] + f * des[k] * (1 + 0.003 * Math.sin(TAU * 5.1 * s + vib + k)) / TAXA) % 1; y += fases[k] * 2 - 1; }
    return lp(y / vozes, i) * env(s, total, ataque, solta);
  }, vol, pan);
}
// flauta: harmônicos suaves, sopro e vibrato que entra depois
function flauta(F, t, nota, dur, vol, { pan = 0 } = {}) {
  const f = hz(nota), total = dur + 0.08, bp = biquad('banda', f * 2, 1.5); let fase = 0;
  F.por(t, total, (s, i) => {
    const vib = Math.sin(TAU * 5.3 * s) * Math.min(1, Math.max(0, s - 0.15) * 3);
    fase += f * (1 + 0.005 * vib) / TAXA;
    const y = Math.sin(TAU * fase) + 0.32 * Math.sin(TAU * 2 * fase) + 0.12 * Math.sin(TAU * 3 * fase) + 0.03 * Math.sin(TAU * 4 * fase);
    return (y * (1 + 0.08 * vib) + bp(ruido(), i) * (0.25 + 0.9 * Math.exp(-s * 25))) * env(s, total, 0.045, 0.09);
  }, vol, pan);
}
// metais: o brilho acompanha a força da nota
function metal(F, t, nota, dur, vol, { pan = 0, brilho = 1500 } = {}) {
  const f = hz(nota), total = dur + 0.15, fs = [0, 0.33, 0.7];
  const lp = biquad('baixa', (s) => 250 + brilho * Math.min(1, s / 0.09) * (0.55 + 0.45 * Math.exp(-s * 2.5)), 0.9);
  F.por(t, total, (s, i) => {
    let y = 0;
    for (let k = 0; k < 3; k++) { fs[k] = (fs[k] + f * (1 + (k - 1) * 0.003) / TAXA) % 1; y += fs[k] * 2 - 1; }
    return Math.tanh(lp(y / 2, i) * 1.4) * env(s, total, 0.05, 0.16);
  }, vol, pan);
}
// coro: serra passando por formantes de "ô"
function coro(F, t, nota, dur, vol, { pan = 0 } = {}) {
  const f = hz(nota), total = dur + 0.6, fs = Array.from({ length: 5 }, () => acaso()), v = fs.map(() => acaso() * 6);
  const form = [[430, 6, 1], [820, 8, 0.55], [2600, 9, 0.12]].map(([c, q, g]) => [biquad('banda', c, q), g]);
  F.por(t, total, (s, i) => {
    let y = 0;
    for (let k = 0; k < 5; k++) { fs[k] = (fs[k] + f * (1 + (k - 2) * 0.004 + 0.006 * Math.sin(TAU * (4.6 + k * 0.2) * s + v[k])) / TAXA) % 1; y += fs[k] * 2 - 1; }
    let z = 0; for (const [b, g] of form) z += b(y / 3, i) * g;
    return z * 2.2 * env(s, total, 0.28, 0.6);
  }, vol, pan);
}
// sino e celesta: parciais que somem em tempos diferentes
function sino(F, t, f, vol, { pan = 0, dur = 3, parciais = [[1, 1, 1], [2.76, 0.5, 0.6], [5.4, 0.25, 0.35], [8.9, 0.12, 0.2]] } = {}) {
  if (typeof f === 'string') f = hz(f);
  F.por(t, dur, (s) => {
    let y = 0; for (const [r, g, q] of parciais) y += g * Math.sin(TAU * f * r * s) * Math.exp(-s * 5 / (dur * q));
    return y * Math.min(1, s / 0.002) * Math.min(1, (dur - s) / 0.05);
  }, vol, pan);
}
const CELESTA = { dur: 2.4, parciais: [[1, 1, 1], [3, 0.18, 0.4], [4.02, 0.2, 0.3]] };
// tambor: grave que cai de tom mais o estalo da pele
function tambor(F, t, vol, { f = 70, dur = 0.7, pele = 0.4, pan = 0 } = {}) {
  let fase = 0; const lp = biquad('baixa', 1800);
  F.por(t, dur, (s, i) => {
    fase += f * (1 + 1.4 * Math.exp(-s * 32)) / TAXA;
    return Math.sin(TAU * fase) * Math.exp(-s * 5 / dur) + lp(ruido(), i) * pele * Math.exp(-s * 55);
  }, vol, pan);
}
function chocalho(F, t, vol, { corte = 6500, dur = 0.09, pan = 0.3 } = {}) {
  const hp = biquad('alta', corte);
  F.por(t, dur, (s, i) => hp(ruido(), i) * Math.min(1, s / 0.004) * Math.exp(-s * 5 / dur), vol, pan);
}
const varrer = (F, t, dur, de, ate, q, vol, forma, pan = 0) => { // ruído que varre de um tom a outro
  const b = biquad('banda', (s) => de * (ate / de) ** Math.min(1, s / dur), q);
  F.por(t, dur, (s, i) => b(ruido(), i) * forma(s / dur), vol, pan);
};
const pico = (onde, forca = 2) => (x) => (x < onde ? (x / onde) : Math.max(0, 1 - (x - onde) / (1 - onde))) ** forca;

// melodia "D5:1 F5:.5 -:2" (nota:tempos; "-" é pausa)
function tocar(melodia, tempo, f, ini = 0) {
  let t = ini;
  for (const x of melodia.trim().split(/\s+/)) { const [nota, d] = x.split(':'); if (nota !== '-') f(t * tempo, nota, Number(d) * tempo); t += Number(d); }
  return t;
}
const AC = { // acordes por nome, do grave ao agudo
  D: 'D3 A3 D4 F#4 A4', G: 'G2 D3 G3 B3 D4', C: 'C3 G3 C4 E4 G4', A: 'A2 E3 A3 C#4 E4', Dm: 'D3 A3 D4 F4 A4', Am: 'A2 E3 A3 C4 E4',
  F: 'F2 C3 F3 A3 C4', Bb: 'Bb2 F3 Bb3 D4 F4', Em: 'E3 B3 E4 G4 B4', Gm: 'G2 D3 G3 Bb3 D4', Bm: 'B2 F#3 B3 D4 F#4', Cm: 'C3 G3 C4 Eb4 G4',
  Ab: 'Ab2 Eb3 Ab3 C4 Eb4', Fm: 'F2 C3 F3 Ab3 C4', Eb: 'Eb3 Bb3 Eb4 G4 Bb4', E: 'E3 B3 E4 G#4 B4', 'F#dim': 'F#3 C4 F#4 A4 C5',
};
const acorde = (n) => AC[n].split(' ');

// ---------- músicas ----------
const MUSICAS = {
  taverna() { // giga em Ré, alaúde, flauta e tambor de mão
    const c = 60 / 200, comp = 6 * c, F = new Faixa(32 * comp), R = new Faixa(32 * comp);
    const H = 'D D G A D D G,A D D D G D A D A,D D'.split(' ').concat('Bm G D A Bm G A A G D Em A D G A D'.split(' '));
    H.forEach((par, k) => par.split(',').forEach((nome, h, L) => {
      const a = acorde(nome), meio = 6 / L.length;
      for (let e = 0; e < meio; e += 3) {
        const t = (k * 6 + h * meio + e) * c;
        corda(F, t, a[e % 6 ? 1 : 0], 0.55, { brilho: 0.35, dur: 1.1, pan: -0.25 });
        for (const x of [1, 2]) for (const n of a.slice(2, 5)) corda(F, t + x * c + entre(0, 0.012), n, x === 2 ? 0.24 : 0.17, { brilho: 0.6, dur: 0.5, pan: -0.3 });
      }
    }));
    const A1 = 'D5:2 F#5:1 A5:2 F#5:1 E5:1 F#5:1 E5:1 D5:2 A4:1 B4:2 D5:1 G5:2 F#5:1 E5:1 D5:1 B4:1 A4:3';
    const m1 = `${A1} D5:2 F#5:1 A5:2 F#5:1 B5:1 A5:1 F#5:1 D5:2 F#5:1 G5:1 F#5:1 E5:1 C#5:1 D5:1 E5:1 D5:3 -:3`;
    const m2 = `A5:2 F#5:1 D5:2 F#5:1 A5:1 B5:1 A5:1 F#5:2 D5:1 G5:2 B5:1 D6:1 B5:1 G5:1 F#5:2 D5:1 A4:3
      A4:1 B4:1 C#5:1 E5:2 C#5:1 D5:1 E5:1 F#5:1 A5:2 F#5:1 G5:1 F#5:1 E5:1 F#5:1 D5:1 C#5:1 D5:3 -:3`;
    const m3 = `F#5:2 D5:1 B4:3 G5:2 E5:1 D5:3 F#5:1 G5:1 A5:1 D5:2 F#5:1 E5:3 C#5:3 F#5:2 D5:1 B4:3 B4:1 D5:1 G5:1 B5:2 G5:1 A5:2 G5:1 E5:2 C#5:1 A4:3 -:3`;
    const m4 = `B4:1 D5:1 G5:1 B5:2 G5:1 A5:2 F#5:1 D5:3 E5:1 F#5:1 G5:1 B5:2 G5:1 E5:1 F#5:1 G5:1 E5:3 D5:2 F#5:1 A5:2 F#5:1 B5:1 A5:1 G5:1 F#5:1 E5:1 D5:1 E5:1 F#5:1 E5:1 C#5:2 A4:1 D5:3 -:3`;
    let t = 0; for (const m of [m1, m2, m3, m4]) t = tocar(m, c, (s, n, d) => flauta(R, s, n, d * 0.88, 0.2, { pan: 0.2 }), t);
    for (let e = 0; e < 32 * 6; e++) {
      const k = e % 6, s = e * c;
      if (k === 0) tambor(F, s, 0.42, { f: 78, dur: 0.35 });
      if (k === 3) tambor(F, s, 0.26, { f: 110, dur: 0.25, pele: 0.7 });
      chocalho(F, s, [0.13, 0.04, 0.07, 0.11, 0.04, 0.08][k]);
    }
    return salao(F.somar(R), { tam: 0.74, quanto: 0.2 });
  },
  estrada() { // viagem em Ré dórico: harpa, cordas e trompa ao longe
    const c = 60 / 92, F = new Faixa(24 * 4 * c);
    const H = 'Dm C G Dm F C G Am Dm C G Dm F G Dm Dm Bb F C Dm Bb F G A'.split(' ');
    H.forEach((n, k) => {
      const a = acorde(n), t = k * 4 * c;
      [0, 1, 2, 3, 4, 3, 2, 1].forEach((x, e) => corda(F, t + e * c / 2 + entre(0, 0.01), a[x], e ? 0.3 : 0.42, { brilho: 0.45, sustento: 0.998, dur: 2.6, pan: -0.35 + x * 0.12 }));
      a.slice(0, 4).forEach((x, i) => arco(F, t, x, 4 * c, k >= 16 ? 0.085 : 0.06, { pan: (i - 1.5) * 0.4, ataque: 0.7, solta: 0.9, corte: 1100 }));
    });
    tocar(`A4:1.5 D5:.5 E5:1 F5:1 E5:3 C5:1 D5:1.5 B4:.5 G4:1 B4:1 A4:4 C5:1.5 F5:.5 G5:1 A5:1 G5:2 E5:2 D5:1.5 E5:.5 D5:1 B4:1 C5:2 A4:2
      A4:1.5 D5:.5 E5:1 F5:1 G5:3 E5:1 D5:1.5 E5:.5 G5:1 B5:1 A5:4 C6:1.5 A5:.5 F5:1 A5:1 G5:1.5 E5:.5 D5:1 B4:1 D5:4 -:4`, c, (s, n, d) => flauta(F, s, n, d * 0.94, 0.15, { pan: 0.25 }));
    tocar('D4:3 F4:1 A4:3 F4:1 G4:2 E4:2 F4:3 -:1 D4:2 F4:2 C5:3 A4:1 B4:2 D5:2 C#5:4', c, (s, n, d) => metal(F, s, n, d * 0.95, 0.17, { pan: -0.15, brilho: 700 }), 64);
    for (let k = 0; k < 24; k++) { tambor(F, k * 4 * c, 0.24, { f: 58, pele: 0.15 }); if (k >= 8) { tambor(F, (k * 4 + 2.5) * c, 0.12, { f: 70, pele: 0.15 }); } if (k >= 16) for (let e = 0; e < 8; e++) chocalho(F, (k * 4 + e / 2) * c, e % 2 ? 0.03 : 0.05); }
    return salao(F, { tam: 0.86, quanto: 0.32 });
  },
  misterio() { // celesta sobre acordes que não se resolvem
    const c = 60 / 66, F = new Faixa(16 * 4 * c);
    const H = [['E2', 'B2', 'G3', 'F#4'], ['C3', 'G3', 'E4', 'B4'], ['A2', 'E3', 'C4', 'G#4'], ['B2', 'F#3', 'A3', 'D#4']];
    for (let k = 0; k < 16; k++) H[(k >> 1) % 4].forEach((n, i) => { if (k % 2 === 0) arco(F, k * 4 * c, n, 8 * c, 0.1, { pan: (i - 1.5) * 0.45, ataque: 2, solta: 2.4, corte: 750 + (k > 7 ? 350 : 0), vozes: 4 }); });
    const cel = ['E5:1 B5:.5 G5:.5 F#5:2 -:2 D#5:1 E5:1', 'G5:1 E5:.5 B4:.5 F#5:2 -:4', 'A5:1 E5:.5 C5:.5 G#5:2 -:2 F5:1 E5:1', 'D#5:1 A5:.5 F#5:.5 B5:2 -:4'];
    let t = 0;
    for (let v = 0; v < 2; v++) for (const m of cel) { tocar(m, c, (s, n) => { sino(F, s, n, 0.17, { ...CELESTA, pan: 0.3 }); sino(F, s + 1.5 * c, n, 0.055, { ...CELESTA, pan: -0.6 }); }, t); t += 8; }
    tocar('-:4 B4:3 C5:1 B4:4 -:4 C5:2 A4:2 G#4:4 -:4 A4:2 F#4:2', c, (s, n, d) => flauta(F, s, n, d * 0.95, 0.09, { pan: -0.2 }), 32);
    for (let k = 0; k < 8; k++) tambor(F, k * 8 * c, 0.2, { f: 46, dur: 1.6, pele: 0.05 });
    return salao(F, { tam: 0.91, abafar: 0.25, quanto: 0.45 });
  },
  tensao() { // pulso grave, relógio e cordas roçando em semitons
    const c = 60 / 76, F = new Faixa(16 * 4 * c);
    for (let k = 0; k < 4; k++) { arco(F, k * 16 * c, 'D2', 16 * c, 0.17, { ataque: 2, solta: 2, corte: 420, vozes: 4 }); arco(F, k * 16 * c, 'A2', 16 * c, 0.08, { ataque: 3, solta: 2, corte: 500, pan: 0.4 }); }
    [['A4', 'Bb4'], ['F4', 'E4'], ['G#4', 'A4'], ['C5', 'B4'], ['A4', 'Bb4'], ['D5', 'Eb5'], ['C#5', 'D5'], ['G#4', 'A4']].forEach(([a, b], k) => {
      arco(F, (k * 8 + 1) * c, a, 5 * c, 0.055, { pan: -0.5, ataque: 1.8, solta: 1.5, corte: 1900 });
      arco(F, (k * 8 + 3) * c, b, 4 * c, 0.05, { pan: 0.5, ataque: 1.6, solta: 1.4, corte: 1900 });
    });
    for (let b = 0; b < 64; b++) {
      if (b % 2 === 0) { tambor(F, b * c, 0.36, { f: 50, dur: 0.6, pele: 0.06 }); tambor(F, (b + 0.32) * c, 0.22, { f: 46, dur: 0.6, pele: 0.04 }); }
      sino(F, b * c, b % 2 ? 1900 : 2300, 0.022, { dur: 0.07, pan: 0.5 });
      if (b >= 32) ['D3', 'D3', 'Eb3', 'D3'].forEach((n, e) => corda(F, (b + e / 4) * c, b % 8 >= 6 ? { D3: 'F3', Eb3: 'E3' }[n] : n, e ? 0.13 : 0.22, { brilho: 0.3, dur: 0.35, pan: -0.15 }));
    }
    for (const b of [30, 62]) varrer(F, (b - 2) * c, 4 * c, 300, 2600, 1.2, 0.16, pico(0.95, 3));
    return salao(F, { tam: 0.88, quanto: 0.32 });
  },
  combate() { // Ré menor, cordas em colcheias, tambores e metais
    const c = 60 / 144, F = new Faixa(32 * 4 * c), P = new Faixa(32 * 4 * c);
    const H = 'Dm Dm Bb C Dm Dm Gm A Dm Dm Bb C Dm Bb Gm A Bb C Dm Dm Bb C F A Dm Dm Bb C Gm A Dm Dm'.split(' ');
    H.forEach((n, k) => {
      const a = acorde(n), t = k * 4;
      [0, 0, 2, 0, 1, 0, 2, 1].forEach((x, e) => arco(F, (t + e / 2) * c, a[x], 0.32 * c, e % 4 ? 0.2 : 0.29, { ataque: 0.012, solta: 0.09, corte: 1700, pan: -0.3 }));
      arco(F, t * c, a[0], 3.8 * c, 0.13, { ataque: 0.05, solta: 0.2, corte: 600 });
      if (k >= 8) a.slice(2, 5).forEach((x, i) => arco(F, t * c, x, 3.9 * c, 0.055, { ataque: 0.2, solta: 0.4, corte: 1700, pan: 0.2 + i * 0.25 }));
      for (const [b, v] of [[0, 0.6], [1.5, 0.4], [2, 0.5], [3, 0.36], [3.5, 0.4]]) tambor(P, (t + b) * c, v, { f: b === 0 ? 55 : 68, dur: 0.55 });
      if (k % 4 === 3) for (let e = 0; e < 8; e++) tambor(P, (t + 2 + e / 4) * c, 0.16 + e * 0.035, { f: 100, dur: 0.22, pele: 0.8, pan: 0.3 });
      for (let e = 0; e < 8; e++) chocalho(P, (t + e / 2) * c, e % 2 ? 0.07 : 0.035);
      if (k % 8 === 0) varrer(P, t * c, 1.6, 6000, 3000, 0.5, 0.2, (x) => Math.exp(-x * 5));
    });
    const tema = `D4:1.5 F4:.5 A4:2 G4:1.5 F4:.5 E4:1 D4:1 F4:1.5 G4:.5 Bb4:2 A4:1 G4:1 E4:2`;
    const m = `${tema} D4:1.5 F4:.5 A4:2 D5:3 C5:1 Bb4:1.5 A4:.5 G4:1 Bb4:1 A4:4`;
    const m2 = `F4:1.5 Bb4:.5 D5:2 E5:1.5 D5:.5 C5:1 E5:1 F5:3 E5:1 D5:4 D5:1.5 C5:.5 Bb4:2 C5:1.5 Bb4:.5 G4:2 A4:1.5 C5:.5 F5:2 E5:2 C#5:2`;
    const m3 = `D5:1.5 C5:.5 A4:2 F4:1 G4:1 A4:2 Bb4:1.5 A4:.5 F4:2 G4:1 A4:1 C5:2 Bb4:1.5 A4:.5 G4:2 A4:1 G4:1 E4:1 C#4:1 D4:6 -:2`;
    [[m, 32], [m2, 64], [m3, 96]].forEach(([x, i]) => tocar(x, c, (s, n, d) => { metal(F, s, n, d * 0.9, 0.23, { pan: 0.1 }); if (i > 32) arco(F, s, n.replace(/\d/, o => Number(o) + 1), d * 0.95, 0.07, { ataque: 0.06, solta: 0.15, corte: 3200, pan: -0.4 }); }, i));
    return salao(F.somar(P), { tam: 0.8, quanto: 0.2 });
  },
  chefe() { // Dó menor, coro, sino e tambores pesados
    const c = 60 / 126, F = new Faixa(24 * 4 * c), P = new Faixa(24 * 4 * c);
    const H = 'Cm Cm Ab Ab Fm Fm G G Cm Cm Ab Eb Fm Ab G G Ab Eb Fm Cm Ab Fm G G'.split(' ');
    H.forEach((n, k) => {
      const a = n === 'G' ? ['G2', 'D3', 'G3', 'B3', 'D4'] : acorde(n), t = k * 4;
      [0, 0, 0, 1, 0, 0, 2, 1].forEach((x, e) => { arco(F, (t + e / 2) * c, a[x], 0.3 * c, 0.24, { ataque: 0.01, solta: 0.08, corte: 1300, pan: -0.25 }); });
      metal(F, t * c, a[0], 1.6 * c, 0.24, { brilho: 900 }); metal(F, (t + 2.5) * c, a[0], 1.2 * c, 0.2, { brilho: 900 });
      a.slice(1, 5).forEach((x, i) => coro(F, t * c, x, 3.9 * c, k < 8 ? 0.1 : 0.15, { pan: (i - 1.5) * 0.5 }));
      for (const [b, v] of [[0, 0.75], [0.75, 0.4], [1.5, 0.55], [2.5, 0.65], [3.25, 0.4]]) tambor(P, (t + b) * c, v, { f: 47, dur: 0.8, pele: 0.5 });
      if (k % 2) for (let e = 0; e < 6; e++) tambor(P, (t + 3 + e / 6) * c, 0.14 + e * 0.04, { f: 85, dur: 0.25, pele: 0.8, pan: -0.3 });
      if (k % 4 === 0) { sino(P, t * c, 'C3', 0.16, { dur: 5, pan: 0.2 }); varrer(P, t * c, 2.2, 5000, 2200, 0.5, 0.2, (x) => Math.exp(-x * 5)); }
    });
    tocar(`C5:3 D5:1 Eb5:2 D5:1 C5:1 Ab4:3 Bb4:1 G4:4 Ab4:2 C5:2 Eb5:2 C5:2 D5:4 B4:4
      C5:2 Eb5:2 G5:3 F5:1 Eb5:2 D5:1 C5:1 Eb5:4 C5:2 Eb5:1 F5:1 Ab5:2 F5:2 G5:4 D5:4`, c, (s, n, d) => { coro(F, s, n, d * 0.92, 0.2, { pan: 0.1 }); arco(F, s, n, d * 0.95, 0.1, { ataque: 0.1, solta: 0.25, corte: 2600, pan: 0.35 }); }, 32);
    return salao(F.somar(P), { tam: 0.87, quanto: 0.28 });
  },
  descanso() { // fogueira e estrelas: harpa e cordas quentes em Sol
    const c = 60 / 70, F = new Faixa(16 * 4 * c);
    const H = 'G D Em C G D C G Em Bm C G C D G G'.split(' ');
    H.forEach((n, k) => {
      const a = acorde(n), t = k * 4;
      [0, 2, 3, 4, 3, 2, 1, 2].forEach((x, e) => corda(F, (t + e / 2) * c + entre(0, 0.02), a[x], e ? 0.24 : 0.36, { brilho: 0.25, sustento: 0.9985, dur: 3.2, pan: -0.3 + x * 0.12 }));
      a.slice(1, 5).forEach((x, i) => arco(F, t * c, x, 4 * c, 0.05, { pan: (i - 1.5) * 0.45, ataque: 1, solta: 1.2, corte: 800 }));
    });
    tocar(`B4:2 D5:1 G5:1 F#5:3 D5:1 E5:2 G5:1 B5:1 G5:4 D5:2 B4:1 D5:1 A5:3 F#5:1 E5:2 D5:1 C5:1 B4:4
      G5:2 B5:1 G5:1 F#5:3 D5:1 E5:1 G5:1 E5:1 C5:1 D5:4 E5:2 G5:2 F#5:1 E5:1 D5:1 A4:1 G4:5 -:3`, c, (s, n, d) => flauta(F, s, n, d * 0.95, 0.125, { pan: 0.25 }));
    return salao(F, { tam: 0.87, quanto: 0.35 });
  },
  despedida() { // Lá menor, corda sozinha e lamento
    const c = 60 / 60, F = new Faixa(16 * 4 * c);
    const H = 'Am F C G Am F Dm E F G C Am Dm Am E Am'.split(' ');
    H.forEach((n, k) => {
      const a = acorde(n), t = k * 4;
      [[0, 0], [1, 2], [2, 3], [3, 2]].forEach(([b, x]) => corda(F, (t + b) * c + entre(0, 0.02), a[x], b ? 0.24 : 0.36, { brilho: 0.3, sustento: 0.9985, dur: 3.4, pan: -0.2 }));
      a.slice(0, 4).forEach((x, i) => arco(F, t * c, x, 4 * c, k < 4 ? 0.04 : 0.075, { pan: (i - 1.5) * 0.45, ataque: 1.1, solta: 1.4, corte: 900 }));
    });
    tocar(`-:16 E5:3 C5:1 A4:3 C5:1 F5:2 E5:1 D5:1 E5:2 G#4:2 A4:2 C5:1 F5:1 E5:1.5 D5:.5 B4:2 G5:2 E5:1 C5:1 E5:3 -:1
      F5:1.5 E5:.5 D5:2 C5:1.5 B4:.5 A4:2 B4:2 G#4:2 A4:4`, c, (s, n, d) => arco(F, s, n, d * 0.96, 0.24, { ataque: 0.14, solta: 0.3, corte: 2300, vozes: 2, pan: 0.15 }));
    return salao(F, { tam: 0.89, quanto: 0.38 });
  },
};

// ---------- ambientes ----------
// ruído filtrado contínuo; "forma(x)" com x de 0 a 1 na volta inteira precisa terminar como começa
function fundo(seg, tipo, corte, q, vol, forma = () => 1) {
  const F = new Faixa(seg);
  for (let i = 0; i < F.n; i++) { F.e[i] = ruido(); F.d[i] = ruido(); }
  F.filtrar(() => biquad(tipo, corte, q));
  for (let i = 0; i < F.n; i++) { const g = vol * forma(i / F.n); F.e[i] *= g; F.d[i] *= g; }
  return F;
}
const onda = (n, fase = 0) => (x) => 0.5 + 0.5 * Math.sin(TAU * (n * x + fase));
function gotas(F, qtd, fMin, fMax, vol, dur = 0.03) {
  for (let i = 0; i < qtd; i++) { const f = entre(fMin, fMax), v = vol * acaso() ** 2; F.por(acaso() * F.n / TAXA, dur, (s) => Math.sin(TAU * f * s * (1 + s * 6)) * Math.exp(-s * 5 / dur), v, entre(-0.9, 0.9)); }
}
function trovao(F, t, vol, dur = 5) {
  const lp = biquad('baixa', (s) => 60 + 900 * Math.exp(-s * 1.6)); let tremor = 1, alvo = 1;
  F.por(t, dur, (s, i) => { if (i % 2600 === 0) alvo = entre(0.25, 1); tremor += (alvo - tremor) * 0.0008; return lp(ruido(), i) * tremor * Math.min(1, s / 0.06) * Math.exp(-s * 3.2 / dur) * Math.min(1, (dur - s) / 0.5); }, vol * 3, entre(-0.5, 0.5));
}
function canto(F, t, vol, pan) { // um passarinho: trinado de poucas notas
  const base = entre(2600, 4600), n = 2 + Math.floor(acaso() * 5), passo = entre(0.09, 0.17), sobe = entre(-0.3, 0.35);
  for (let k = 0; k < n; k++) { const f = base * (1 + entre(-0.12, 0.12)), d = passo * 0.75; let fase = 0; F.por(t + k * passo, d, (s) => { fase += f * (1 + sobe * s / d + 0.03 * Math.sin(TAU * 38 * s)) / TAXA; return Math.sin(TAU * fase) * Math.sin(Math.PI * s / d) ** 1.5; }, vol, pan); }
}
function uivo(F, t, f, dur, vol, pan = 0) {
  let fase = 0;
  F.por(t, dur, (s) => { const x = s / dur; fase += f * (0.72 + 0.34 * Math.min(1, x * 5) - 0.22 * Math.max(0, x - 0.65) / 0.35 + 0.008 * Math.sin(TAU * 5 * s)) / TAXA; return (Math.sin(TAU * fase) + 0.4 * Math.sin(TAU * 2 * fase) + 0.12 * Math.sin(TAU * 3 * fase)) * env(s, dur, 0.18, 0.5); }, vol, pan);
}
const AMBIENTES = {
  chuva() { const F = fundo(30, 'alta', 1100, 0.6, 0.13, (x) => 0.85 + 0.15 * onda(3)(x)); F.somar(fundo(30, 'baixa', 480, 0.7, 0.3)); gotas(F, 5200, 1200, 5200, 0.2); return F; },
  tempestade() {
    const F = fundo(40, 'alta', 900, 0.6, 0.17, (x) => 0.65 + 0.35 * onda(4)(x)); gotas(F, 5000, 1000, 4200, 0.18);
    F.somar(fundo(40, 'banda', 340, 1.1, 0.7, (x) => onda(3, 0.2)(x) ** 1.5)); for (const [t, v] of [[3, 0.75], [15, 0.4], [24, 0.9], [34, 0.35]]) trovao(F, t, v, 6);
    return salao(F, { quanto: 0.12 });
  },
  floresta() {
    const F = fundo(40, 'banda', 900, 0.5, 0.09, (x) => 0.4 + 0.6 * onda(4)(x)); F.somar(fundo(40, 'alta', 4200, 0.6, 0.025, (x) => onda(5, 0.3)(x)));
    for (let k = 0; k < 6; k++) { const pan = entre(-0.9, 0.9), v = entre(0.03, 0.1); for (let t = entre(0, 5); t < 40; t += entre(2.5, 8)) canto(F, t, v, pan); }
    return salao(F, { tam: 0.8, quanto: 0.25 });
  },
  noite() {
    const F = fundo(36, 'baixa', 420, 0.6, 0.13, (x) => 0.6 + 0.4 * onda(3)(x));
    for (const [f, pan, per, v] of [[4250, -0.6, 0.9, 0.05], [4600, 0.7, 1.2, 0.04], [3900, 0.1, 1.5, 0.028]]) for (let t = 0; t < 36 - 1e-6; t += per) for (let k = 0; k < 3; k++) F.por(t + k * 0.055, 0.045, (s) => Math.sin(TAU * f * s) * Math.sin(Math.PI * s / 0.045), v, pan);
    for (const [t, v, p] of [[6, 0.12, -0.4], [22, 0.08, 0.5]]) { for (const [d, dur] of [[0, 0.35], [0.6, 0.18], [0.85, 0.7]]) F.por(t + d, dur, (s) => (Math.sin(TAU * 390 * s) + 0.15 * Math.sin(TAU * 780 * s)) * Math.sin(Math.PI * s / dur), v, p); }
    return salao(F, { tam: 0.82, quanto: 0.22 });
  },
  caverna() {
    const F = fundo(36, 'baixa', 130, 0.8, 1.1, (x) => 0.7 + 0.3 * onda(2)(x)); F.somar(fundo(36, 'banda', 420, 3, 0.1, (x) => onda(3, 0.4)(x)));
    for (let k = 0; k < 26; k++) { const f = entre(700, 1900); F.por(entre(0, 36), 0.12, (s) => Math.sin(TAU * f * s * (1 + 2.5 * s)) * Math.exp(-s * 45) * Math.min(1, s / 0.002), entre(0.12, 0.4), entre(-0.8, 0.8)); }
    return salao(F, { tam: 0.93, abafar: 0.2, quanto: 0.55 });
  },
  fogueira() {
    const F = fundo(30, 'baixa', 260, 0.7, 0.5, (x) => 0.6 + 0.25 * onda(7)(x) + 0.15 * onda(17, 0.3)(x)); F.somar(fundo(30, 'banda', 1500, 0.6, 0.05, (x) => 0.6 + 0.4 * onda(11)(x)));
    for (let k = 0; k < 420; k++) { const d = entre(0.004, 0.02), b = biquad('banda', entre(1200, 5200), 1.2); F.por(entre(0, 30), d, (s, i) => b(ruido(), i) * Math.exp(-s * 4 / d), 1.0 * acaso() ** 3 + 0.05, entre(-0.6, 0.6)); }
    return F;
  },
  mar() {
    const F = fundo(40, 'baixa', 320, 0.6, 0.35, (x) => 0.5 + 0.5 * onda(5)(x)); F.somar(fundo(40, 'banda', 900, 0.4, 0.32, (x) => onda(5, 0.95)(x) ** 2.5)); F.somar(fundo(40, 'alta', 2600, 0.6, 0.11, (x) => onda(5, 0.86)(x) ** 4));
    return F;
  },
  vento() {
    const F = new Faixa(36);
    for (const [f, q, v, n, fase] of [[260, 2.5, 0.9, 2, 0], [480, 5, 0.6, 3, 0.4], [820, 9, 0.35, 5, 0.7]]) { const G = new Faixa(36); for (let i = 0; i < G.n; i++) { G.e[i] = ruido(); G.d[i] = ruido(); } G.filtrar((dir) => biquad('banda', (s) => f * (1 + 0.35 * Math.sin(TAU * (n * s / 36 + fase + (dir ? 0.06 : 0)))), q)); for (let i = 0; i < G.n; i++) { const g = v * (0.25 + 0.75 * onda(n, fase)(i / G.n)); G.e[i] *= g; G.d[i] *= g; } F.somar(G); }
    return salao(F, { quanto: 0.15 });
  },
};

// ---------- efeitos ----------
const curto = (seg, f, sala) => { const F = new Faixa(seg, false); f(F); return sala ? salao(F, sala) : F; };
const EFEITOS = {
  espada: () => curto(1.6, (F) => { varrer(F, 0, 0.16, 900, 4200, 1.5, 0.7, pico(0.7)); for (const [r, g] of [[1, 1], [1.47, 0.8], [2.09, 0.7], [2.71, 0.5], [3.63, 0.4]]) F.por(0.13, 1.3, (s) => Math.sin(TAU * 1870 * r * s) * Math.exp(-s * (4 + r * 2)), 0.22 * g, r / 4 - 0.4); varrer(F, 0.13, 0.05, 5000, 2500, 0.6, 1.2, (x) => 1 - x); }, { quanto: 0.18 }),
  flecha: () => curto(1, (F) => { corda(F, 0, 'E3', 0.7, { brilho: 0.9, sustento: 0.95, dur: 0.25 }); varrer(F, 0.04, 0.36, 3800, 1300, 2.5, 1, pico(0.4), 0.3); tambor(F, 0.4, 0.8, { f: 140, dur: 0.16, pele: 1.4 }); sino(F, 0.4, 210, 0.25, { dur: 0.35 }); }, { quanto: 0.1 }),
  impacto: () => curto(1, (F) => { tambor(F, 0.01, 1, { f: 62, dur: 0.5, pele: 1.5 }); varrer(F, 0.01, 0.14, 1600, 300, 0.7, 1.3, (x) => (1 - x) ** 2); }, { quanto: 0.12 }),
  explosao: () => curto(3.4, (F) => { const lp = biquad('baixa', (s) => 80 + 5000 * Math.exp(-s * 4.5)); F.por(0, 3.2, (s, i) => Math.tanh(lp(ruido(), i) * 4) * Math.min(1, s / 0.004) * Math.exp(-s * 1.7) * Math.min(1, (3.2 - s) / 0.4), 0.8); tambor(F, 0, 1.1, { f: 36, dur: 1.8, pele: 0 }); for (let k = 0; k < 40; k++) varrer(F, entre(0.3, 2.4), 0.03, entre(800, 3000), 500, 1, 0.3 * acaso(), (x) => 1 - x, entre(-0.8, 0.8)); }, { quanto: 0.2 }),
  magia: () => curto(2.6, (F) => { varrer(F, 0, 0.8, 500, 6000, 3, 0.5, pico(0.85, 2)); 'D5 F#5 A5 C#6 E6 A6 C#7 E7'.split(' ').forEach((n, k) => sino(F, 0.12 + k * 0.075, n, 0.2, { ...CELESTA, dur: 1.6, pan: k / 4 - 0.8 })); for (let k = 0; k < 24; k++) sino(F, entre(0.7, 1.7), entre(3000, 7000), 0.03, { dur: 0.35, pan: entre(-0.9, 0.9) }); }, { tam: 0.88, quanto: 0.4 }),
  cura: () => curto(3, (F) => { ['G4', 'B4', 'D5', 'G5'].forEach((n, k) => coro(F, k * 0.08, n, 1.4, 0.16, { pan: k / 2 - 0.75 })); 'G5 B5 D6 G6'.split(' ').forEach((n, k) => sino(F, 0.1 + k * 0.16, n, 0.2, { ...CELESTA, pan: 0.4 - k * 0.25 })); }, { tam: 0.88, quanto: 0.4 }),
  trovao: () => curto(5, (F) => { varrer(F, 0, 0.25, 3500, 900, 0.5, 1.2, (x) => (1 - x) ** 2); trovao(F, 0.04, 1, 4.8); }, { quanto: 0.15 }),
  porta: () => curto(2.6, (F) => { // dobradiça que range, depois a batida
    let fase = 0; const b1 = biquad('banda', 900, 5), b2 = biquad('banda', 2100, 7);
    F.por(0, 1.55, (s, i) => { const f = 34 + 42 * Math.sin(Math.PI * s / 1.55) ** 2 + 9 * Math.sin(TAU * 2.3 * s) + 5 * Math.sin(TAU * 7 * s); fase += f / TAXA; const p = fase % 1 < 0.06 ? 1 : 0; return (b1(p, i) + 0.6 * b2(p, i)) * env(s, 1.55, 0.15, 0.2); }, 4);
    tambor(F, 1.7, 1, { f: 75, dur: 0.4, pele: 1.2 }); varrer(F, 1.7, 0.1, 900, 300, 0.8, 0.9, (x) => 1 - x);
  }, { tam: 0.82, quanto: 0.25 }),
  passos: () => curto(3, (F) => { for (let k = 0; k < 5; k++) { const t = 0.05 + k * 0.55, p = k % 2 ? 0.25 : -0.25; tambor(F, t, 0.55, { f: 80, dur: 0.14, pele: 0.9, pan: p }); varrer(F, t + 0.09, 0.09, 1400, 700, 0.8, 0.35, pico(0.3), p); } }, { tam: 0.84, quanto: 0.3 }),
  rugido: () => curto(2.8, (F) => { // garganta grave com aspereza
    let fase = 0; const fs = [[320, 3], [700, 4], [1300, 4]].map(([f, q]) => biquad('banda', (s) => f * (0.8 + 0.5 * Math.sin(Math.PI * Math.min(1, s / 2.2))), q)); const lp = biquad('baixa', 2600);
    F.por(0, 2.3, (s, i) => { fase += (58 + 34 * Math.sin(Math.PI * s / 2.3) + 6 * ruido()) / TAXA; const aspero = 0.6 + 0.4 * Math.sin(TAU * 27 * s + 2 * Math.sin(TAU * 3 * s)); const x = ((fase % 1) * 2 - 1) * 0.8 + ruido() * 0.55; let y = 0; for (const f of fs) y += f(x, i); return Math.tanh(lp(y, i) * 2.6 * aspero) * env(s, 2.3, 0.22, 0.8); }, 0.8);
  }, { tam: 0.85, quanto: 0.3 }),
  uivo: () => curto(4.6, (F) => { uivo(F, 0, 520, 2.9, 0.4, -0.2); uivo(F, 1.5, 610, 2.3, 0.14, 0.6); }, { tam: 0.92, quanto: 0.5 }),
  sino: () => curto(5, (F) => sino(F, 0, 196, 0.6, { dur: 5, parciais: [[0.5, 0.5, 1], [1, 1, 0.8], [1.19, 0.6, 0.6], [1.5, 0.35, 0.5], [2, 0.6, 0.45], [2.74, 0.3, 0.3], [3.76, 0.2, 0.2], [5.4, 0.15, 0.1]] }), { quanto: 0.25 }),
  moedas: () => curto(1.6, (F) => { for (let k = 0; k < 15; k++) { const t = 0.9 * acaso() ** 1.4, f = entre(3600, 6400); sino(F, t, f, entre(0.08, 0.22), { dur: 0.4, pan: entre(-0.5, 0.5), parciais: [[1, 1, 1], [1.41, 0.7, 0.7], [2.3, 0.4, 0.4]] }); } }, { quanto: 0.1 }),
  vitoria: () => curto(4, (F) => { const c = 0.17; [['D4', 'F#4', 'A4', 0, 0.9], ['D4', 'F#4', 'A4', 1, 0.9], ['D4', 'F#4', 'A4', 2, 0.9], ['G4', 'B4', 'D5', 3, 2.6], ['E4', 'A4', 'C#5', 6, 1.8], ['F#4', 'A4', 'D5', 8, 8]].forEach(([a, b, d, t, n]) => [a, b, d].forEach((x, i) => metal(F, t * c, x, n * c, 0.26, { pan: (i - 1) * 0.4, brilho: 2300 }))); [0, 3, 8].forEach(t => tambor(F, t * c, 0.7, { f: 65 })); varrer(F, 8 * c, 1.8, 7000, 3500, 0.5, 0.3, (x) => Math.exp(-x * 4)); }, { quanto: 0.25 }),
  derrota: () => curto(4.2, (F) => { tocar('A4:1 G#4:1 G4:1 F#4:4', 0.42, (t, n, d) => { metal(F, t, n, d * 0.95, 0.3, { brilho: 900, pan: -0.2 }); metal(F, t, n.replace('4', '3'), d * 0.95, 0.24, { brilho: 700, pan: 0.2 }); }); tambor(F, 1.26, 0.9, { f: 44, dur: 1.6 }); }, { tam: 0.88, quanto: 0.3 }),
  coracao: () => curto(3.4, (F) => { for (let k = 0; k < 4; k++) { tambor(F, 0.02 + k * 0.82, 1, { f: 48, dur: 0.32, pele: 0.05 }); tambor(F, 0.27 + k * 0.82, 0.7, { f: 42, dur: 0.34, pele: 0.03 }); } }),
};

// ---------- gravação ----------
function gravar(id, F, { lufs, kbps }) {
  F.filtrar(() => biquad('alta', 28));
  const m = F.circular ? Math.round(SOBRA * TAXA) : 0, n = F.n + 2 * m, pcm = new Float32Array(n * 2);
  let maior = 0;
  for (let i = 0; i < n; i++) { const k = (i - m + F.n) % F.n; pcm[2 * i] = F.e[k]; pcm[2 * i + 1] = F.d[k]; maior = Math.max(maior, Math.abs(F.e[k]), Math.abs(F.d[k])); }
  const entrada = ['-hide_banner', '-f', 'f32le', '-ar', TAXA, '-ac', 2, '-i', '-'].map(String);
  const rodar = (args, dados) => { const r = spawnSync('ffmpeg', [...entrada, ...args], { input: dados, maxBuffer: 1e8 }); if (r.status !== 0) throw new Error(r.stderr?.toString() || String(r.error)); return r.stderr.toString(); };
  const medido = Number(rodar(['-af', 'ebur128', '-f', 'null', '-'], Buffer.from(pcm.buffer)).match(/I:\s+(-?[\d.]+) LUFS(?![\s\S]*I:\s+-?[\d.]+ LUFS)/)?.[1]);
  // ganho até o volume pedido; picos passam por uma curva suave em vez de estourar
  const ganho = lufs == null ? 0.89 / maior : 10 ** ((lufs - medido) / 20);
  for (let i = 0; i < pcm.length; i++) { const v = pcm[i] * ganho, a = Math.abs(v); pcm[i] = a > 0.6 ? Math.sign(v) * (0.6 + 0.3 * Math.tanh((a - 0.6) / 0.3)) : v; }
  rodar(['-y', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, new URL(`${id}.mp3`, DESTINO).pathname], Buffer.from(pcm.buffer));
  console.log(id.padEnd(12), (F.n / TAXA).toFixed(3) + ' s', 'pico', (maior * ganho).toFixed(2));
}

mkdirSync(DESTINO, { recursive: true });
const so = process.argv.slice(2);
for (const [grupo, receitas, opc] of [['musicas', MUSICAS, { lufs: -18, kbps: 112 }], ['ambientes', AMBIENTES, { lufs: -23, kbps: 96 }], ['efeitos', EFEITOS, { kbps: 96 }]]) {
  for (const s of CATALOGO[grupo]) {
    if (so.length && !so.includes(s.id)) continue;
    semente = [...s.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    const F = receitas[s.id]();
    if (F.circular && Math.abs(F.n / TAXA - s.dur) > 0.001) throw new Error(`${s.id}: dur em sons.json deve ser ${(F.n / TAXA).toFixed(4)}`);
    gravar(s.id, F, opc);
  }
}
