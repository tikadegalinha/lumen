// Lumen: contas da grade (sem tela, para poder testar no PC).

// Distância em casas entre duas casas, conforme a regra de diagonal do pacote:
//   "1"           toda diagonal vale 1 casa (padrão)
//   "1-2-1"       diagonais alternam 1 e 2 casas
//   "euclidiana"  distância real, arredondada para baixo
export function distanciaCasas(dx, dy, regra = '1') {
  dx = Math.abs(dx); dy = Math.abs(dy);
  const diag = Math.min(dx, dy), reto = Math.max(dx, dy) - diag;
  if (regra === '1-2-1') return reto + diag + Math.floor(diag / 2);
  if (regra === 'euclidiana') return Math.floor(Math.hypot(dx, dy) + 1e-9);
  return reto + diag;
}

// Casa (coluna, linha) que contém um ponto do mundo.
export function casaDoPonto(x, y, tam) {
  return { c: Math.floor(x / tam), l: Math.floor(y / tam) };
}

// Formata a distância usando o tamanho de casa do pacote.
export function textoDistancia(casas, grade = {}) {
  const tam = Number(grade.tamanho) || 1;
  const unidade = grade.unidade || 'casas';
  const valor = (Math.round(casas * tam * 100) / 100).toLocaleString('pt-BR');
  return grade.tamanho ? `${valor} ${unidade} (${casas} ${casas === 1 ? 'casa' : 'casas'})` : `${casas} ${casas === 1 ? 'casa' : 'casas'}`;
}
