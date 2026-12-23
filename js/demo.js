// Lumen: mesa de demonstração. Um combate pronto para testar sem criar nada.
// Enquanto ela está aberta, o que era do usuário fica guardado em estado.demo.guardado e volta ao sair.
// Os personagens de exemplo têm "demo: true": saem junto com a demonstração e nunca vão para a nuvem.
import { estado, mudou, novoId } from './store.js';
import { novoPersonagem, calcularFicha } from './pack.js';

export const PACOTE_DEMO = 'exemplo-d20';
const ARTE = 'biblioteca/ilustracoes/';

const HEROIS = [
  { nome: 'Dandara', img: 'cavaleira-02.jpg', x: 11, y: 12, notas: 'Guarda da vila. Luta de perto, com a lança.',
    valores: { nivel: 3, forca: 16, agilidade: 12, vigor: 14, mente: 10, presenca: 12, armadura: 2, escudo: true, origem: 'Fronteira', objetivo: 'Trazer o sino da vila de volta' } },
  { nome: 'Nina', img: 'maga-02.jpg', x: 12, y: 13, notas: 'Aprendiz de magia. A Faísca gasta 1 de Foco.',
    valores: { nivel: 3, forca: 8, agilidade: 14, vigor: 12, mente: 16, presenca: 13, armadura: 0, origem: 'Cidade', objetivo: 'Descobrir por que os goblins queriam o sino' } },
  { nome: 'Tainá', img: 'arqueira-02.jpg', x: 11, y: 14, notas: 'Caçadora. A Funda acerta de longe e gasta pedras.',
    valores: { nivel: 3, forca: 12, agilidade: 17, vigor: 12, mente: 12, presenca: 10, armadura: 1, origem: 'Campo', objetivo: 'Proteger a floresta' } },
];
const INIMIGOS = [
  { nome: 'Goblin', img: 'goblin-01.jpg', x: 10, y: 9, pvMax: 9, defesa: 12, armadura: 0, ataque: '1d20+3', dano: '1d6' },
  { nome: 'Goblin arqueiro', img: 'goblin-03.jpg', x: 15, y: 7, pvMax: 7, defesa: 13, armadura: 0, ataque: '1d20+4', dano: '1d6' },
  { nome: 'Rei goblin', img: 'goblin-04.jpg', x: 12, y: 4, tam: 2, pvMax: 24, defesa: 13, armadura: 1, ataque: '1d20+5', dano: '1d8+2' },
];

// Monta tudo a partir do pacote, sem mexer no estado.
export function montarDemo(pacote) {
  const personagens = HEROIS.map(h => {
    const p = novoPersonagem(pacote, h.nome);
    Object.assign(p.valores, h.valores);
    Object.assign(p, { demo: true, retrato: ARTE + h.img, notas: h.notas });
    const v = calcularFicha(pacote, p);
    for (const c of pacote.ficha.campos) if (c.tipo === 'recurso') p.recursos[c.id] = v[`${c.id}_max`];
    return p;
  });
  const base = { tam: 1, oculto: false, aura: null, condicoes: [] };
  const tokens = [
    ...HEROIS.map((h, i) => ({ ...base, id: novoId('t'), nome: h.nome, x: h.x, y: h.y, img: ARTE + h.img, cor: '#5c9ce2', lado: 'heroi', cid: personagens[i].id })),
    ...INIMIGOS.map(({ img, ...m }) => ({ ...base, id: novoId('t'), ...m, pv: m.pvMax, img: ARTE + img, cor: '#e26d5c', lado: 'inimigo', cid: null })),
  ];
  return {
    personagens,
    mesa: { cols: 24, rows: 16, m: 1.5, fundo: 'biblioteca/mapas/acampamento.jpg', fundoNome: 'Mesa de demonstração', tex: 'grama', nevoa: false, nv: '', des: [], vis: false, visR: 0, tokens },
    combate: { ativo: false, rodada: 1, vez: 0, parts: [] },
    chat: [{ id: novoId('m'), hora: Date.now(), tipo: 'texto', autor: 'Mestre', texto: 'Os goblins roubaram o sino da vila. Vocês seguiram as pegadas até o acampamento, e o portão está aberto. O que vocês fazem?' }],
  };
}

const avisarTudo = () => ['pacote', 'personagens', 'mesa', 'combate', 'chat'].forEach(mudou);

// Abre a demonstração, ou recomeça se ela já estiver aberta.
export function entrarDemo(pacote) {
  const guardado = estado.demo?.guardado
    || { mesa: estado.mesa, combate: estado.combate, chat: estado.chat, pacoteAtivo: estado.pacoteAtivo };
  const d = montarDemo(pacote);
  estado.personagens = [...estado.personagens.filter(p => !p.demo), ...d.personagens];
  Object.assign(estado, { mesa: d.mesa, combate: d.combate, chat: d.chat, pacoteAtivo: pacote.id, demo: { guardado, passo: 0 } });
  avisarTudo();
}

// Fecha a demonstração e devolve a mesa de antes. O que a pessoa criou de seu (fichas, cenas, notas) fica.
export function sairDemo() {
  if (!estado.demo) return false;
  const { pacoteAtivo, ...resto } = estado.demo.guardado;
  Object.assign(estado, resto);
  // se a pessoa escolheu outro sistema durante a demonstração, a escolha continua valendo
  if (estado.pacoteAtivo === PACOTE_DEMO) estado.pacoteAtivo = pacoteAtivo;
  estado.personagens = estado.personagens.filter(p => !p.demo);
  delete estado.demo;
  avisarTudo();
  return true;
}
