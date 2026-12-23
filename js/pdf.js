// Lumen: gera arquivos PDF simples (texto, linhas e imagens JPEG), sem biblioteca de fora.
// Usa as fontes que todo leitor de PDF já tem (Helvetica), com os acentos do português.
// As medidas são em pontos (1/72 de polegada) e o "y" conta de cima para baixo.

export const A4 = { largura: 595.28, altura: 841.89 };

// largura de cada letra, do código 32 ao 255 (WinAnsi), em milésimos do tamanho da fonte
const LARGURAS = {
  normal: '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 350 556 350 222 556 333 1000 556 556 333 1000 667 333 1000 350 611 350 350 222 222 333 333 350 556 1000 333 1000 500 333 944 350 500 667 278 333 556 556 556 556 260 556 333 737 370 556 584 333 737 333 400 584 333 333 333 556 537 278 333 333 365 556 834 834 834 611 667 667 667 667 667 667 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 500 556 556 556 556 278 278 278 278 556 556 556 556 556 556 556 584 611 556 556 556 556 500 556 500',
  negrito: '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 350 556 350 278 556 500 1000 556 556 333 1000 667 333 1000 350 611 350 350 278 278 500 500 350 556 1000 333 1000 556 333 944 350 500 667 278 333 556 556 556 556 280 556 333 737 370 556 584 333 737 333 400 584 333 333 333 611 556 278 333 333 365 556 834 834 834 611 722 722 722 722 722 722 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 556 556 556 556 556 278 278 278 278 611 611 611 611 611 611 611 584 611 611 611 611 611 556 611 556',
};
for (const k of Object.keys(LARGURAS)) LARGURAS[k] = LARGURAS[k].split(' ').map(Number);

// códigos 128 a 159 do WinAnsi; os outros são iguais aos do Unicode
const ESPECIAIS = '€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ';
const TROCAS = { '≤': '<=', '≥': '>=', '≠': '!=', '−': '-', '→': '->', '←': '<-', '\t': '  ', '\u2009': ' ', '\u202f': ' ', '\u200b': '' };

function codigo(c) {
  const n = c.codePointAt(0);
  if ((n >= 32 && n < 127) || (n >= 160 && n < 256)) return n;
  const i = n ? ESPECIAIS.indexOf(c) : -1;
  return i >= 0 ? 128 + i : 0;
}
export const limpar = (s) => String(s ?? '').normalize('NFC').replace(/\r\n?/g, '\n')
  .replace(/[≤≥≠−→←\t\u2009\u202f\u200b]/g, c => TROCAS[c]).replace(/[\0-\x09\x0b-\x1f\x7f]/g, '');
// tem letra que a fonte do PDF não conhece (emoji, cirílico, japonês...)?
export const foraDaFonte = (s) => [...s].some(c => !codigo(c));

export function larguraTexto(s, tam, negrito = false) {
  const L = LARGURAS[negrito ? 'negrito' : 'normal'];
  let t = 0;
  for (const c of s) { const n = codigo(c); t += n ? L[n - 32] : 1000; }
  return t * tam / 1000;
}

// Quebra um texto em linhas que cabem na largura. Palavra maior que a linha é cortada.
export function quebrar(texto, largura, tam, negrito = false) {
  const linhas = [];
  for (const par of limpar(texto).split('\n')) {
    let linha = '';
    for (let palavra of par.split(' ')) {
      const junto = linha ? linha + ' ' + palavra : palavra;
      if (larguraTexto(junto, tam, negrito) <= largura) { linha = junto; continue; }
      if (linha) { linhas.push(linha); linha = ''; }
      while (larguraTexto(palavra, tam, negrito) > largura) {
        const letras = [...palavra];
        let n = 1;
        while (n < letras.length && larguraTexto(letras.slice(0, n + 1).join(''), tam, negrito) <= largura) n++;
        if (n >= letras.length) break;
        linhas.push(letras.slice(0, n).join('')); palavra = letras.slice(n).join('');
      }
      linha = palavra;
    }
    linhas.push(linha);
  }
  return linhas;
}

const n2 = (x) => String(Math.round(x * 100) / 100);
const rgb = (cor) => [1, 3, 5].map(i => n2(parseInt(cor.slice(i, i + 2), 16) / 255)).join(' ');
const hex = (s) => '<' + [...s].map(c => (codigo(c) || 63).toString(16).padStart(2, '0')).join('') + '>';
const hex16 = (s) => { let r = '<FEFF'; for (let i = 0; i < s.length; i++) r += s.charCodeAt(i).toString(16).padStart(4, '0'); return r + '>'; };

// "textoEmImagem(texto, { tam, negrito, cor })" (opcional) desenha o que a fonte não conhece e
// devolve { bytes, w, h, largura, altura, base }. Sem ele, essas letras viram "?".
export function criarPdf({ titulo = '', textoEmImagem = null } = {}) {
  const paginas = [], imagens = [];
  let atual = null;
  const Y = (y) => n2(A4.altura - y);
  const doc = {
    paginas,
    novaPagina() { atual = []; paginas.push(atual); },
    usarPagina(i) { atual = paginas[i]; },
    texto(s, x, y, { tam = 10, negrito = false, cor = '#000000' } = {}) {
      s = limpar(s);
      if (!s.trim()) return;
      if (textoEmImagem && foraDaFonte(s)) {
        const im = textoEmImagem(s, { tam, negrito, cor });
        if (im) { doc.imagem(im, x, y - im.base, im.largura, im.altura); return; }
      }
      atual.push(`BT /${negrito ? 'F2' : 'F1'} ${n2(tam)} Tf ${rgb(cor)} rg ${n2(x)} ${Y(y)} Td ${hex(s)} Tj ET`);
    },
    linha(x1, y1, x2, y2, { cor = '#000000', grossura = 0.5 } = {}) {
      atual.push(`${rgb(cor)} RG ${n2(grossura)} w ${n2(x1)} ${Y(y1)} m ${n2(x2)} ${Y(y2)} l S`);
    },
    caixa(x, y, w, h, { cor = '#000000', grossura = 0.6 } = {}) {
      atual.push(`${rgb(cor)} RG ${n2(grossura)} w ${n2(x)} ${Y(y + h)} ${n2(w)} ${n2(h)} re S`);
    },
    // im: { bytes (JPEG), w, h } em pixels
    imagem(im, x, y, w, h) {
      let i = imagens.indexOf(im);
      if (i < 0) i = imagens.push(im) - 1;
      atual.push(`q ${n2(w)} 0 0 ${n2(h)} ${n2(x)} ${Y(y + h)} cm /I${i} Do Q`);
    },
    bytes() {
      const enc = new TextEncoder(), partes = [], posicoes = [];
      let tam = 0;
      const por = (p) => { const b = typeof p === 'string' ? enc.encode(p) : p; partes.push(b); tam += b.length; };
      const objeto = (n, dicionario, dados) => {
        posicoes[n] = tam;
        por(`${n} 0 obj\n`);
        if (dados) { por(`<< ${dicionario} /Length ${dados.length} >>\nstream\n`); por(dados); por('\nendstream'); } else por(`<< ${dicionario} >>`);
        por('\nendobj\n');
      };
      // 1 catálogo, 2 lista de páginas, 3 e 4 fontes, 5 informações, depois as imagens e as páginas
      const im0 = 6, pag0 = im0 + imagens.length;
      por('%PDF-1.4\n'); por(new Uint8Array([37, 226, 227, 207, 211, 10]));
      objeto(1, '/Type /Catalog /Pages 2 0 R /Lang (pt-BR) /ViewerPreferences << /DisplayDocTitle true >>');
      objeto(2, `/Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${pag0 + i * 2} 0 R`).join(' ')}]`);
      objeto(3, '/Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding');
      objeto(4, '/Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding');
      objeto(5, `/Title ${hex16(titulo)} /Producer (Lumen)`);
      imagens.forEach((im, i) => objeto(im0 + i, `/Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, im.bytes));
      const xobj = imagens.length ? ` /XObject << ${imagens.map((_, i) => `/I${i} ${im0 + i} 0 R`).join(' ')} >>` : '';
      paginas.forEach((ops, i) => {
        const n = pag0 + i * 2;
        objeto(n, `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.largura} ${A4.altura}] /Contents ${n + 1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobj} >>`);
        objeto(n + 1, '', enc.encode(ops.join('\n')));
      });
      const total = pag0 + paginas.length * 2, inicio = tam;
      por(`xref\n0 ${total}\n0000000000 65535 f \n${posicoes.slice(1).map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}`);
      por(`trailer\n<< /Size ${total} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${inicio}\n%%EOF\n`);
      const saida = new Uint8Array(tam);
      let i = 0;
      for (const p of partes) { saida.set(p, i); i += p.length; }
      return saida;
    },
  };
  return doc;
}
