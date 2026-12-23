// Lumen: começo simples. Quem é novo vê só as abas essenciais; as outras aparecem quando
// são usadas, no fim do guia da demonstração ou pelo botão "Mais abas".
// estado.comeco só existe para quem abriu o Lumen pela primeira vez; sem ele, todas as abas aparecem.
import { estado, mudou, ouvir } from './store.js';

const $ = (s, el = document) => el.querySelector(s);

export const ABAS_ESSENCIAIS = ['chat', 'montar', 'personagens'];
export const abaVisivel = (comeco, aba) => !comeco || ABAS_ESSENCIAIS.includes(aba) || comeco.abas.includes(aba);

// alvo: o que fica destacado. pronto(tipo): a mudança mostra que a pessoa já fez o passo?
const ultima = () => estado.chat[estado.chat.length - 1];
export const PASSOS = [
  { titulo: 'Mova um personagem', texto: () => 'Arraste Dandara, a cavaleira, até o lado do goblin perto da fogueira.',
    pronto: (tipo, ini) => tipo === 'mesa' && estado.mesa.tokens.some(t => t.lado === 'heroi' && ini[t.id] && ini[t.id] !== `${t.x},${t.y}`) },
  { titulo: 'Ataque', texto: () => 'Toque em Dandara. No fim do painel dela, em Atacar, escolha Lança curta e toque no goblin. Se ele estiver longe, use a Funda da Tainá.',
    pronto: (tipo) => tipo === 'chat' && ultima()?.tipo === 'rolagem' && estado.mesa.tokens.some(t => ultima().rotulo.includes(` em ${t.nome}`)) },
  { titulo: 'Abra uma ficha', aba: 'personagens', texto: (abrir) => `${abrir} Fichas e toque em Ficha ao lado de um nome. Vida e defesa se calculam sozinhas.`,
    pronto: (tipo) => tipo === 'ficha' },
  { titulo: 'Role um dado', aba: 'chat', texto: (abrir) => `${abrir} Chat e toque no d20. Também dá para escrever /r 1d20+3.`,
    pronto: (tipo) => tipo === 'chat' && ultima()?.tipo === 'rolagem' },
  { titulo: 'Comece o combate', aba: 'combate', texto: (abrir) => `${abrir} Combate, toque em Pôr todos do mapa e depois em Começar combate. O Lumen sorteia a ordem e avisa de quem é a vez.`,
    pronto: (tipo) => tipo === 'combate' && estado.combate.ativo },
  { titulo: 'Você já sabe jogar', fim: true, texto: () => 'Agora todas as abas estão à vista. Mestre guarda criaturas e encontros, Manual traz as regras, Pacotes troca o sistema e Online chama os amigos.' },
];

export function iniciarComeco(D) {
  // D: { sairDemo(), fecharFicha() }
  let inicio = {}, feito = false;

  // ---------- abas ----------
  function aplicarAbas() {
    document.querySelectorAll('.abas [data-aba]').forEach(b => { b.hidden = !abaVisivel(estado.comeco, b.dataset.aba); });
    $('#btn-mais-abas').hidden = !estado.comeco;
  }
  function revelar(...abas) {
    const novas = abas.filter(a => !abaVisivel(estado.comeco, a));
    if (!novas.length) return;
    estado.comeco.abas.push(...novas);
    mudou('comeco'); aplicarAbas();
  }
  function liberarTudo() {
    if (!estado.comeco) return;
    delete estado.comeco;
    mudou('comeco'); aplicarAbas();
  }
  $('#btn-mais-abas').addEventListener('click', liberarTudo);

  // ---------- guia da demonstração ----------
  const el = $('#guia'), selo = $('#selo-demo');
  const celular = () => getComputedStyle($('#btn-painel')).display !== 'none';

  function render() {
    selo.hidden = !estado.demo;
    document.querySelectorAll('.guia-alvo').forEach(x => x.classList.remove('guia-alvo'));
    const passo = PASSOS[estado.demo?.passo];
    el.hidden = !passo;
    document.body.classList.toggle('guiando', !!passo);
    if (!passo) return;
    const i = estado.demo.passo;
    el.querySelector('strong').textContent = passo.titulo;
    el.querySelector('small').textContent = passo.fim ? '' : `${i + 1} de ${PASSOS.length - 1}`;
    el.querySelector('p').textContent = passo.texto(celular() ? 'Toque em 💬 Painel, abra' : 'Abra a aba');
    el.querySelector('.guia-acoes').innerHTML = passo.fim
      ? '<button data-guia="fechar">Continuar aqui</button><button class="primario" data-guia="sair">Começar a minha mesa</button>'
      : `${i ? '<button data-guia="voltar">Voltar</button>' : ''}<button data-guia="proximo" class="${feito ? 'primario' : ''}">${feito ? '✓ Feito. Próximo' : 'Pular'}</button>`;
    if (passo.aba && !feito) {
      $(`.abas [data-aba="${passo.aba}"]`).classList.add('guia-alvo');
      $('#btn-painel').classList.add('guia-alvo');
    }
  }
  function irPara(i) {
    if (!estado.demo) return;
    estado.demo.passo = i;
    feito = false;
    inicio = Object.fromEntries(estado.mesa.tokens.map(t => [t.id, `${t.x},${t.y}`]));
    mudou('demo');
    const passo = PASSOS[i];
    if (passo?.fim) liberarTudo(); else if (passo?.aba) revelar(passo.aba);
    render();
  }
  function fez(tipo) {
    const passo = PASSOS[estado.demo?.passo];
    if (feito || !passo?.pronto?.(tipo, inicio)) return;
    feito = true; render();
  }
  ouvir((ev) => fez(ev.tipo));
  document.addEventListener('click', (e) => {
    const acao = e.target.closest('[data-guia]')?.dataset.guia;
    if (acao === 'proximo') D.fecharFicha(); // no celular a ficha cobre o que o próximo passo usa
    if (acao === 'proximo') irPara(estado.demo.passo + 1);
    if (acao === 'voltar') irPara(estado.demo.passo - 1);
    if (acao === 'fechar') irPara(null);
    if (acao === 'abrir') irPara(0);
    if (acao === 'sair') D.sairDemo();
  });

  aplicarAbas();
  if (estado.demo) irPara(estado.demo.passo);
  return { aplicarAbas, revelar, liberarTudo, fez, irPara, render };
}
