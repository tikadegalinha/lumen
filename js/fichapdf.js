// Lumen: ficha em PDF, para imprimir ou guardar. Segue as seções do pacote, então vale para qualquer sistema.
import { analisar, avaliar } from './dice.js';
import { calcularFicha, secoesDaFicha, valorOpcao, nomeOpcao } from './pack.js';
import { criarPdf, quebrar, larguraTexto, A4 } from './pdf.js';
import { atalhosDe } from './atalhos.js';

const MARGEM = 40, UTIL = A4.largura - MARGEM * 2, FIM = A4.altura - 46, VAO = 12;
const COR = { texto: '#1a1a1a', rotulo: '#5c5c5c', titulo: '#8a5a00', linha: '#bdbdbd' };
const NOMES_ATAQUE = { ataque_total: 'total do ataque', ataque_maior: 'maior dado do ataque', ataque_menor: 'menor dado do ataque', ataque_d1: '1º dado do ataque',
  ataque_d2: '2º dado do ataque', ataque_natural: 'dado natural do ataque', ataque_critico: 'crítico (1 ou 0)' };

// ---------- fórmulas com os números da ficha ----------
// "1d20 + mod_forca + treino" vira "1d20 + 5", que é o que serve no papel.
export function formulaComValores(texto, vars) {
  const fixo = (n) => !n || (n.k !== 'dado' && !(n.k === 'var' && !(n.nome in vars)) && fixo(n.a) && fixo(n.b) && (n.args || []).every(fixo));
  const junta = (termos, soma) => {
    let s = '';
    for (const [sinal, t] of termos) s += s ? ` ${sinal < 0 ? '-' : '+'} ${t}` : (sinal < 0 ? '-' : '') + t;
    if (!s) return String(soma);
    return soma ? `${s} ${soma < 0 ? '-' : '+'} ${Math.abs(soma)}` : s;
  };
  const valor = (n) => avaliar(n, vars).total;
  const parte = (n) => { const t = escrever(n); return / /.test(t) && n.k === 'bin' ? `(${t})` : t; };
  // soma os números e deixa os dados
  function somar(n, sinal, termos) {
    if (fixo(n)) return sinal * valor(n);
    if (n.k === 'bin' && (n.op === '+' || n.op === '-')) return somar(n.a, sinal, termos) + somar(n.b, n.op === '-' ? -sinal : sinal, termos);
    if (n.k === 'neg') return somar(n.a, -sinal, termos);
    if (n.k === 'fn' && (n.nome === 'if' || n.nome === 'se') && n.args.length === 3 && fixo(n.args[0])) return somar(valor(n.args[0]) ? n.args[1] : n.args[2], sinal, termos);
    termos.push([sinal, parte(n)]);
    return 0;
  }
  function escrever(n) {
    if (fixo(n)) return String(valor(n));
    if (n.k === 'dado') return n.d.texto.replace(/\{([^}]+)\}/g, (t, v) => (v.trim() in vars ? String(Math.max(0, Math.floor(Number(vars[v.trim()]) || 0))) : NOMES_ATAQUE[v.trim()] || t));
    if (n.k === 'var') return NOMES_ATAQUE[n.nome] || n.nome;
    if (n.k === 'fn' && !((n.nome === 'if' || n.nome === 'se') && fixo(n.args[0]))) return `${n.nome}(${n.args.map(escrever).join(', ')})`;
    if (n.k === 'bin' && !['+', '-'].includes(n.op)) return `${parte(n.a)} ${n.op === '*' ? '×' : n.op} ${parte(n.b)}`;
    if (n.k === 'nao') return `!${parte(n.a)}`;
    const termos = [], soma = Math.round(somar(n, 1, termos) * 1000) / 1000;
    return junta(termos, soma);
  }
  try { return escrever(analisar(texto)); } catch { return String(texto); }
}

// ---------- montagem da página ----------
// Tudo vira "blocos" { h, desenhar(y) }. O título da seção nunca fica sozinho no fim da página.

const num = (n) => (typeof n === 'number' ? (Number.isInteger(n) ? String(n) : n.toFixed(1)) : String(n ?? ''));

// retrato e textoEmImagem são opcionais (só existem no navegador)
export function montarFichaPdf(pac, p, { jogador = '', retrato = null, textoEmImagem = null } = {}) {
  const F = pac.ficha, v = calcularFicha(pac, p);
  const doc = criarPdf({ titulo: `${p.nome} (${pac.nome})`, textoEmImagem });
  const porId = new Map([...F.atributos.map(a => [a.id, a]), ...(F.campos || []).map(c => [c.id, { ...c, calculado: true }])]);

  // uma casa da grade: nome pequeno em cima, valor embaixo
  function casa(rotulo, valor, w, { negrito = false, tam = 10.5 } = {}) {
    const rs = quebrar(rotulo, w, 7.5), vs = quebrar(valor, w, tam, negrito), alt = tam * 1.22;
    return { h: rs.length * 9 + vs.length * alt + 7, desenhar(x, y, h) {
      rs.forEach((l, i) => doc.texto(l, x, y + 7 + i * 9, { tam: 7.5, cor: COR.rotulo }));
      vs.forEach((l, i) => doc.texto(l, x, y + rs.length * 9 + tam * 0.95 + i * alt, { tam, negrito, cor: COR.texto }));
      doc.linha(x, y + h - 3, x + w, y + h - 3, { cor: COR.linha });
    } };
  }
  function marcar(rotulo, ligado, w) {
    const rs = quebrar(rotulo, w - 13, 9);
    return { h: rs.length * 11 + 4, desenhar(x, y) {
      doc.caixa(x, y + 2, 7.5, 7.5, { cor: COR.rotulo });
      if (ligado) { doc.linha(x + 1.5, y + 3.5, x + 6, y + 8, { grossura: 1.2 }); doc.linha(x + 6, y + 3.5, x + 1.5, y + 8, { grossura: 1.2 }); }
      rs.forEach((l, i) => doc.texto(l, x + 13, y + 9 + i * 11, { tam: 9, cor: COR.texto }));
    } };
  }
  // casas lado a lado; cada fileira é um bloco
  function grade(fabricas, colunas) {
    const w = (UTIL - VAO * (colunas - 1)) / colunas, blocos = [];
    for (let i = 0; i < fabricas.length; i += colunas) {
      const casas = fabricas.slice(i, i + colunas).map(f => f(w)), h = Math.max(...casas.map(c => c.h));
      blocos.push({ h, desenhar: (y) => casas.forEach((c, k) => c.desenhar(MARGEM + k * (w + VAO), y, h)) });
    }
    return blocos;
  }
  // texto longo: uma linha por bloco, para poder continuar na outra página. Vazio: linhas para escrever à mão.
  function textoLongo(rotulo, texto) {
    const blocos = [];
    if (!String(texto ?? '').trim()) blocos.push({ h: 54, desenhar: (y) => { for (let i = 1; i <= 3; i++) doc.linha(MARGEM, y + i * 18 - 3, MARGEM + UTIL, y + i * 18 - 3, { cor: COR.linha }); } });
    else for (const l of quebrar(texto, UTIL, 10)) blocos.push({ h: 13, desenhar: (y) => doc.texto(l, MARGEM, y + 10, { tam: 10, cor: COR.texto }) });
    if (rotulo) { // junto da primeira linha, para não ficar sozinho no fim da página
      const { h, desenhar } = blocos[0];
      blocos[0] = { h: h + 11, desenhar: (y) => { doc.texto(rotulo, MARGEM, y + 8, { tam: 7.5, cor: COR.rotulo }); desenhar(y + 11); } };
    }
    blocos.push({ h: 5, desenhar() {} });
    return blocos;
  }

  function itens(ids, colunas) {
    const blocos = []; let fila = [];
    const soltar = () => { if (fila.length) blocos.push(...grade(fila, colunas)); fila = []; };
    for (const id of ids) {
      const a = porId.get(id); if (!a) continue;
      if (a.calculado) { fila.push(w => casa(a.nome, num(v[id]), w, { negrito: true })); continue; }
      const val = p.valores[id];
      if (a.tipo === 'area') { soltar(); blocos.push(...textoLongo(a.nome, val)); continue; }
      if (a.tipo === 'caixa') { fila.push(w => marcar(a.nome, val, w)); continue; }
      const op = a.tipo === 'lista' && (a.opcoes || []).find(o => String(valorOpcao(o)) === String(val));
      const texto = op !== undefined && op !== false ? nomeOpcao(op) : num(val);
      if (a.largo) { soltar(); blocos.push(...grade([w => casa(a.nome, texto, w)], 1)); } else fila.push(w => casa(a.nome, texto, w));
    }
    soltar();
    return blocos;
  }
  const comNumeros = (f) => formulaComValores(f, v);
  // há sistemas em que o ataque sempre acerta (fórmula "0"): aí só o dano interessa
  const golpe = (a, alcance) => (w) => casa(a.nome, [comNumeros(a.ataque ?? a.formula).replace(/^0$/, ''), a.dano && 'Dano: ' + comNumeros(a.dano), alcance && `Alcance: ${alcance} m`].filter(Boolean).join('  ·  '), w, { tam: 9.5 });
  const condicoes = (pac.condicoes || []).filter(c => (p.condicoes || []).includes(c.id));
  const blocosProntos = {
    municao: () => grade((F.municoes || []).map(m => w => casa(m.nome, num(p.municao?.[m.id] ?? 0), w)), 4),
    ataques: () => grade((F.ataques || []).map(a => golpe(a, a.alcance)), 2),
    rolagens: () => grade((F.rolagens || []).map(r => w => casa(r.nome, comNumeros(r.formula), w, { tam: 9.5 })), 3),
    condicoes: () => (condicoes.length ? condicoes.flatMap(c => textoLongo('', c.nome + (c.efeito ? ': ' + c.efeito : ''))) : []),
    notas: () => textoLongo('', p.notas),
  };

  const secoes = secoesDaFicha(pac).map(sec => ({ titulo: sec.titulo, blocos: [
    ...itens(sec.itens, Math.max(1, Math.min(6, Number(sec.colunas) || 4))),
    ...grade(sec.recursos.map(id => w => casa(porId.get(id).nome, `${num(p.recursos?.[id] ?? 0)} / ${num(v[`${id}_max`] ?? 0)}`, w, { negrito: true })), 4),
    ...(sec.bloco ? blocosProntos[sec.bloco]() : []),
  ] }));
  const atalhos = atalhosDe(p);
  if (atalhos.length) secoes.push({ titulo: 'Atalhos de rolagem', blocos: grade(atalhos.map(a => golpe(a)), 2) });
  if (pac.aviso_ficha) secoes.push({ titulo: '', blocos: quebrar(pac.aviso_ficha, UTIL, 7.5).map(l => ({ h: 9.5, desenhar: (y) => doc.texto(l, MARGEM, y + 8, { tam: 7.5, cor: COR.rotulo }) })) });

  // cabeçalho
  let y = MARGEM;
  doc.novaPagina();
  const lado = 68, x = retrato ? MARGEM + lado + 14 : MARGEM;
  if (retrato) doc.imagem(retrato, MARGEM, y, lado, lado);
  let yt = y + (retrato ? 6 : 0);
  for (const l of quebrar(p.nome, MARGEM + UTIL - x, 22, true)) { doc.texto(l, x, yt + 19, { tam: 22, negrito: true }); yt += 26; }
  for (const l of quebrar([pac.nome, jogador && `Jogador: ${jogador}`].filter(Boolean).join('  ·  '), MARGEM + UTIL - x, 10)) { doc.texto(l, x, yt + 10, { tam: 10, cor: COR.rotulo }); yt += 13; }
  y = Math.max(yt, retrato ? y + lado : 0) + 10;

  for (const { titulo, blocos } of secoes) {
    if (!blocos.length) continue;
    const linhasTitulo = titulo ? quebrar(titulo, UTIL, 11, true) : [], alturaTitulo = linhasTitulo.length ? linhasTitulo.length * 14 + 7 : 0;
    y += 8;
    if (y + alturaTitulo + blocos[0].h > FIM) { doc.novaPagina(); y = MARGEM; }
    if (titulo) {
      linhasTitulo.forEach((l, i) => doc.texto(l, MARGEM, y + 11 + i * 14, { tam: 11, negrito: true, cor: COR.titulo }));
      doc.linha(MARGEM, y + alturaTitulo - 5, MARGEM + UTIL, y + alturaTitulo - 5, { cor: COR.titulo, grossura: 0.8 });
      y += alturaTitulo;
    }
    for (const b of blocos) {
      if (y + b.h > FIM) { doc.novaPagina(); y = MARGEM; }
      b.desenhar(y); y += b.h;
    }
  }

  // rodapé em todas as páginas
  const rodape = quebrar(`${p.nome}  ·  Lumen`, UTIL - 90, 8)[0];
  doc.paginas.forEach((_, i) => {
    const t = `Página ${i + 1} de ${doc.paginas.length}`;
    doc.usarPagina(i);
    doc.texto(rodape, MARGEM, A4.altura - 26, { tam: 8, cor: COR.rotulo });
    doc.texto(t, MARGEM + UTIL - larguraTexto(t, 8), A4.altura - 26, { tam: 8, cor: COR.rotulo });
  });
  return doc.bytes();
}

export const nomeDoArquivo = (nome) => (String(nome).replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 80) || 'Ficha') + '.pdf';

// ---------- só no navegador ----------

function canvasParaJpeg(c, qualidade) {
  const b = atob(c.toDataURL('image/jpeg', qualidade).split(',')[1]);
  return { bytes: Uint8Array.from(b, x => x.charCodeAt(0)), w: c.width, h: c.height };
}
function desenharTexto(s, { tam, negrito, cor }) {
  const k = 4, c = document.createElement('canvas'), fonte = `${negrito ? 'bold ' : ''}${tam * k}px Helvetica, Arial, sans-serif`;
  let g = c.getContext('2d');
  g.font = fonte;
  const largura = Math.min(UTIL, g.measureText(s).width / k), altura = tam * 1.4, base = tam * 1.05;
  c.width = Math.ceil(largura * k); c.height = Math.ceil(altura * k);
  g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
  g.font = fonte; g.fillStyle = cor; g.fillText(s, 0, base * k, c.width);
  return { ...canvasParaJpeg(c, 0.92), largura, altura, base };
}
// o retrato vira um JPEG quadrado, com o mesmo corte da ficha. Se não der para ler a imagem, a ficha sai sem ele.
async function lerRetrato(src) {
  if (!src) return null;
  try {
    const img = await new Promise((ok, erro) => {
      const i = new Image(); i.crossOrigin = 'anonymous';
      setTimeout(erro, 5000); i.onload = () => ok(i); i.onerror = erro; i.src = src;
    });
    const c = document.createElement('canvas'); c.width = c.height = 320;
    const g = c.getContext('2d'), w = img.naturalWidth || 320, h = img.naturalHeight || 320, m = Math.min(w, h);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 320, 320);
    g.drawImage(img, (w - m) / 2, (h - m) * 0.2, m, m, 0, 0, 320, 320);
    return canvasParaJpeg(c, 0.88);
  } catch { return null; }
}

// Gera e entrega o arquivo. Devolve false se este aparelho não consegue salvar arquivos.
export async function baixarFichaPdf(pac, p, jogador) {
  // o app de Android é uma janela sem gerenciador de downloads
  if (window.Capacitor?.isNativePlatform?.()) return false;
  const bytes = montarFichaPdf(pac, p, { jogador, retrato: await lerRetrato(p.retrato), textoEmImagem: desenharTexto });
  const arquivo = new File([bytes], nomeDoArquivo(p.nome), { type: 'application/pdf' });
  // no iPhone e no iPad, o menu Compartilhar é onde ficam "Imprimir" e "Salvar em Arquivos"
  const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (iOS && navigator.canShare?.({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo] }); return true; }
    catch (e) { if (e.name === 'AbortError') return true; /* senão, baixa do jeito comum */ }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(arquivo); a.download = arquivo.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
