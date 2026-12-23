// Lumen: painéis do mapa (montar o mapa, token selecionado, combate e opções das ferramentas).
import { estado, mudou, novoId } from './store.js';
import { criarMesa, normalizarMapa, CORES, CHAOS, FORMAS, DESENHO } from './mesa.js';
import { escolherMapa, escolherImagem, imagemDeFundo, janela } from './biblioteca.js';
import { calcularFicha } from './pack.js';
import { rolar, avaliar, descrever, contextoDados } from './dice.js';
import { codificar } from './dados3d.js';
import { cobertura, paredesDe } from './visao.js';
import { lerImagem, apagarImagem, idDaImagem, separarImagens, porNoLixo, lixoVencido } from './imagens.js';
import { lerMapaVtt, desenhosDoVtt, MAX_CASAS } from './uvtt.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function iniciarMapa(D) {
  // D: { pacoteAtivo, pacoteDe, postar, rolarNoChat, abrirFicha, avisar, nomeJogador }
  estado.mesa = normalizarMapa(estado.mesa || {});
  if (!estado.combate) estado.combate = { ativo: false, rodada: 1, vez: 0, parts: [] };
  if (!Array.isArray(estado.cenas)) estado.cenas = [];
  if (typeof estado.notas !== 'string') estado.notas = '';
  // cenas guardadas por versões antigas trazem a imagem dentro
  separarImagens(estado.cenas).then(m => { if (m) mudou('cenas'); });
  lixoVencido(estado).forEach(apagarImagem);

  // nome para o chat: numa mesa online, o de um token escondido não aparece
  const nomeNoChat = (t) => D.nomePublico?.(t) || t.nome;
  const personagem = (id) => estado.personagens.find(p => p.id === id);

  // recurso de vida: o pacote pode dizer qual é (combate.vida); senão, o primeiro recurso da ficha
  function recursoVida(pac) {
    const campos = pac?.ficha?.campos || [];
    return campos.find(c => c.id === pac?.combate?.vida) || campos.find(c => c.tipo === 'recurso');
  }
  function vidaDoToken(t) {
    const p = t.cid && personagem(t.cid);
    if (p) {
      const pac = D.pacoteDe(p), rec = recursoVida(pac);
      if (!rec) return null;
      const v = calcularFicha(pac, p);
      return { atual: Number(p.recursos[rec.id] ?? 0), max: Number(v[`${rec.id}_max`] ?? 0), nome: rec.nome };
    }
    if (t.pvMax > 0) return { atual: Number(t.pv ?? t.pvMax), max: Number(t.pvMax), nome: 'Vida' };
    return null;
  }
  function condicoesDoToken(t) {
    const pac = D.pacoteAtivo(), lista = pac?.condicoes || [];
    const p = t.cid && personagem(t.cid);
    const ids = p ? p.condicoes : t.condicoes || [];
    return ids.map(id => lista.find(c => c.id === id) || { id, nome: id }).filter(Boolean);
  }

  const mesa = criarMesa($('#mapa'), {
    grade: () => D.pacoteAtivo()?.grade || {},
    barraDoToken: vidaDoToken,
    condicoesDoToken,
    abrirToken(t) { if (t.cid) D.abrirFicha(t.cid); },
    aoSelecionar: renderPainelToken,
    avisar: D.avisar,
    jogador: () => D.jogador?.(),
    podeMexer: (t) => (D.podeMexer ? D.podeMexer(t) : true),
    aoSinal: (x, y) => D.aoSinal?.(x, y),
    aoEscolherAlvo: (alvo) => { const a = atacando; atacando = null; usarModo('mover'); if (a) atacar(a.tid, a.ataque, alvo); },
  });
  let atacando = null;

  // ---------- opções da ferramenta ----------
  const DICAS = {
    mover: 'Arraste tokens para mover (as setas do teclado também). Arraste o vazio para andar. Roda do mouse ou pinça: zoom. Duplo clique abre a ficha. Shift+clique junta vários.',
    selec: 'Arraste uma caixa para selecionar vários tokens. O grupo anda junto.',
    regua: 'Arraste para medir a distância.',
    area: 'Arraste do centro (ou da origem) até o alcance. A área mostra quem é atingido.',
    desenho: '',
    nevoa: 'Pinte para revelar ou esconder partes do mapa. O mestre vê através da névoa.',
    sinal: 'Toque para mostrar um sinal para a mesa.',
    alvo: 'Toque no alvo. Esc cancela.',
  };
  const DICAS_DES = {
    caneta: 'Arraste para desenhar à mão.', parede: 'Arraste de um canto da casa até outro: a parede encaixa nas linhas.',
    porta: 'Arraste sobre a linha onde fica a porta.', abrir: 'Toque numa porta para abrir ou fechar. Porta aberta deixa ver através.',
    arm: 'Toque numa casa para pôr uma armadilha. Toque de novo para tirar.', borracha: 'Toque num desenho para apagar.',
  };
  function renderOpcoes() {
    const st = mesa.st, el = $('#opcoes-modo');
    let html = '';
    if (st.modo === 'area') html = `<div class="chips">${Object.entries(FORMAS).map(([k, l]) => `<button class="chip ${st.forma === k ? 'ligado' : ''}" data-forma="${k}">${l}</button>`).join('')}</div>`;
    if (st.modo === 'desenho') html = `<div class="chips">${Object.entries(DESENHO).map(([k, l]) => `<button class="chip ${st.des.f === k ? 'ligado' : ''}" data-des="${k}">${l}</button>`).join('')}</div>
      ${st.des.f === 'caneta' ? `<div class="cores">${CORES.map(c => `<button class="cor ${st.des.cor === c ? 'ligado' : ''}" style="background:${c}" data-cor-caneta="${c}" aria-label="Cor ${c}"></button>`).join('')}</div>` : ''}
      ${st.des.f === 'arm' ? `<div class="chips"><button class="chip ${st.des.oc ? 'ligado' : ''}" data-arm-oc="1">Escondida dos jogadores</button><button class="chip ${!st.des.oc ? 'ligado' : ''}" data-arm-oc="0">Visível</button></div>` : ''}
      <div class="chips"><button class="chip" data-des-acao="desfazer">Desfazer desenho</button><button class="chip" data-des-acao="limpar">Apagar todos</button></div>`;
    if (st.modo === 'nevoa') html = `<div class="chips"><button class="chip ${st.pincel === '1' ? 'ligado' : ''}" data-pincel="1">Revelar</button><button class="chip ${st.pincel === '0' ? 'ligado' : ''}" data-pincel="0">Esconder</button>
      ${[1, 3, 5].map(n => `<button class="chip ${st.pTam === n ? 'ligado' : ''}" data-ptam="${n}">Pincel ${n}×${n}</button>`).join('')}
      <button class="chip" data-nv="tudo">Revelar tudo</button><button class="chip" data-nv="nada">Cobrir tudo</button></div>
      ${estado.mesa.nevoa ? '' : '<p class="ajuda">A névoa está desligada. <button class="chip" data-nv="ligar">Ligar névoa</button></p>'}`;
    const dica = st.modo === 'desenho' ? DICAS_DES[st.des.f] : DICAS[st.modo];
    el.innerHTML = html;
    el.hidden = !html;
    $('#dica-mesa').textContent = dica;
  }
  $('#opcoes-modo').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const st = mesa.st, d = b.dataset;
    if (d.forma) st.forma = d.forma;
    if (d.des) st.des.f = d.des;
    if (d.corCaneta) st.des.cor = d.corCaneta;
    if (d.armOc) st.des.oc = d.armOc === '1';
    if (d.desAcao === 'desfazer') { estado.mesa.des.pop(); mudou('mesa'); }
    if (d.desAcao === 'limpar') { if (!confirmar(b)) return; estado.mesa.des = []; mudou('mesa'); }
    if (d.pincel) st.pincel = d.pincel;
    if (d.ptam) st.pTam = Number(d.ptam);
    if (d.nv === 'ligar') { estado.mesa.nevoa = true; mudou('mesa'); }
    if (d.nv === 'tudo' || d.nv === 'nada') { estado.mesa.nevoa = true; estado.mesa.nv = (d.nv === 'tudo' ? '1' : '0').repeat(estado.mesa.cols * estado.mesa.rows); mudou('mesa'); }
    renderOpcoes();
  });

  function usarModo(m) {
    if (D.jogador?.() && (m === 'desenho' || m === 'nevoa')) m = 'mover';
    mesa.setModo(m);
    document.body.classList.toggle('mirando', m === 'alvo');
    $$('[data-modo]').forEach(b => b.classList.toggle('ativo', b.dataset.modo === m));
    renderOpcoes();
  }
  $$('[data-modo]').forEach(b => b.addEventListener('click', () => usarModo(b.dataset.modo)));
  $('#btn-desfazer').addEventListener('click', () => { if (!mesa.desfazer()) D.avisar('Nada para desfazer'); });
  $('#btn-zoom-mais').addEventListener('click', () => mesa.zoom(1));
  $('#btn-zoom-menos').addEventListener('click', () => mesa.zoom(-1));
  $('#btn-enquadrar').addEventListener('click', () => mesa.enquadrar());
  $('#btn-como-jogador').addEventListener('click', (e) => {
    mesa.st.comoJogador = !mesa.st.comoJogador;
    e.currentTarget.classList.toggle('ativo', mesa.st.comoJogador);
    D.avisar(mesa.st.comoJogador ? 'Vendo como os jogadores' : 'Vendo como mestre');
    mesa.desenhar();
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select, .janela')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); mesa.desfazer(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const atalhos = { v: 'mover', s: 'selec', r: 'regua', a: 'area', d: 'desenho', n: 'nevoa', p: 'sinal' };
    if (atalhos[k]) { usarModo(atalhos[k]); return; }
    const setas = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
    if (setas[k] && mesa.selecionados.length) { e.preventDefault(); mesa.moverSelecionados(...setas[k]); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && mesa.selecionados.length) mesa.removerTokens(mesa.selecionados.map(t => t.id));
    if (e.key === 'Escape') { if (atacando) { atacando = null; usarModo('mover'); return; } mesa.selecionar([]); }
  });

  // ---------- montar o mapa ----------
  // paredes e luzes que vieram com um mapa não servem para outra imagem
  const semImportados = (des) => des.filter(d => !d.i);
  const trazerTokens = (C) => C.tokens.forEach(t => { t.x = Math.max(0, Math.min(t.x, C.cols - (t.tam || 1))); t.y = Math.max(0, Math.min(t.y, C.rows - (t.tam || 1))); });
  function renderMontar() {
    const C = estado.mesa, R = Number(C.visR) || 0, met = (n) => (n * C.m).toLocaleString('pt-BR');
    const naoNoMapa = estado.personagens.filter(p => !C.tokens.some(t => t.cid === p.id));
    $('#aba-montar').innerHTML = `
      <section class="bloco"><h3>Colocar no mapa</h3>
        <div class="linha-acoes">
          <button data-m="herois" ${naoNoMapa.length ? '' : 'disabled'}>Personagens (${naoNoMapa.length})</button>
          <button data-m="avulso">Token avulso</button>
          <button data-m="manual">Do manual</button>
        </div>
        <p class="ajuda">Heróis entram pela esquerda e inimigos pela direita.</p></section>

      <section class="bloco"><h3>Cenário</h3>
        <div class="linha-acoes"><button class="primario" data-m="mapa-pronto">Escolher mapa pronto</button><button data-m="mapa-meu">Usar imagem minha</button><button data-m="mapa-vtt">Importar mapa com paredes</button>
        ${C.fundo ? '<button data-m="tirar-fundo">Tirar imagem</button>' : ''}</div>
        ${C.fundoNome ? `<p class="ajuda">Agora: ${esc(C.fundoNome)}</p>` : ''}
        <p class="ajuda">O mapa com paredes é um arquivo .dd2vtt, .uvtt ou .df2vtt, que programas como Dungeondraft, DungeonFog e Arkenforge exportam. Paredes, portas e luzes entram prontas.</p>
        <label class="rot">Chão sem imagem</label>
        <div class="chips">${Object.entries(CHAOS).map(([k, [l]]) => `<button class="chip ${C.tex === k ? 'ligado' : ''}" data-tex="${k}">${l}</button>`).join('')}</div>
        <div class="tres">
          <label class="rot">Colunas<input type="number" min="5" max="${MAX_CASAS}" data-cfg="cols" value="${C.cols}"></label>
          <label class="rot">Linhas<input type="number" min="5" max="${MAX_CASAS}" data-cfg="rows" value="${C.rows}"></label>
          <label class="rot">Metros por casa<input type="number" min="0.1" step="0.5" data-cfg="m" value="${C.m}"></label>
        </div></section>

      <section class="bloco"><h3>Visão e luz</h3>
        <p class="ajuda">Com a visão ligada, os jogadores só veem o que os heróis enxergam. Paredes e portas fechadas (ferramenta Desenhar) bloqueiam a visão.</p>
        <div class="chips">
          <button class="chip ${!C.vis ? 'ligado' : ''}" data-vis="off">Desligada</button>
          <button class="chip ${C.vis && !R ? 'ligado' : ''}" data-vis="claro">Lugar claro</button>
          <button class="chip ${C.vis && R ? 'ligado' : ''}" data-vis="escuro">Lugar escuro</button></div>
        ${C.vis && R ? `<label class="rot">No escuro, cada herói enxerga até</label><div class="chips">${[1, 2, 3, 4, 6, 8].map(n => `<button class="chip ${R === n ? 'ligado' : ''}" data-visr="${n}">${n} ${n === 1 ? 'casa' : 'casas'} · ${met(n)} m</button>`).join('')}</div>
          <p class="ajuda">Tochas e lanternas: selecione o token, ligue a aura e marque "É luz".</p>` : ''}
        <div class="chips"><button class="chip ${C.nevoa ? 'ligado' : ''}" data-nevoa="1">Névoa de guerra ${C.nevoa ? 'ligada' : 'desligada'}</button></div></section>

      <section class="bloco"><h3>Cenas preparadas</h3>
        <p class="ajuda">Guarde o mapa com os tokens para usar depois, como a próxima sala da masmorra.</p>
        <div class="linha-acoes"><input id="cena-nome" placeholder="Nome da cena" maxlength="40" style="flex:1"><button data-m="cena-salvar">Guardar a atual</button></div>
        <ul class="lista">${estado.cenas.map(c => `<li><span class="nome">${esc(c.nome)}<span class="sub">${c.cfg.cols}×${c.cfg.rows} · ${c.cfg.tokens.length} tokens</span></span>
          <button data-cena-usar="${esc(c.id)}">Usar</button><button class="perigo" data-cena-apagar="${esc(c.id)}">✕</button></li>`).join('') || '<li class="ajuda">Nenhuma cena guardada.</li>'}</ul></section>

      <section class="bloco"><h3>Anotações do mestre</h3>
        <textarea id="notas-mestre" placeholder="Só aparecem para você">${esc(estado.notas)}</textarea></section>

      <div class="linha-acoes"><button class="perigo" data-m="limpar-tokens">Tirar todos os tokens</button></div>`;
  }

  $('#aba-montar').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const C = estado.mesa, d = b.dataset;
    if (d.m === 'herois') {
      const novos = estado.personagens.filter(p => !C.tokens.some(t => t.cid === p.id)).map(p => mesa.adicionarToken({ nome: p.nome, cid: p.id, lado: 'heroi', img: p.retrato || '' }));
      mesa.selecionar(novos.map(t => t.id));
    }
    if (d.m === 'avulso') escolherImagem((src) => { const t = mesa.adicionarToken({ nome: 'Token', img: src }); mesa.selecionar([t.id]); });
    if (d.m === 'manual') { $('[data-aba="compendio"]').click(); D.avisar('Use "Colocar no mapa" num monstro do manual'); }
    if (d.m === 'mapa-pronto') escolherMapa((m) => { Object.assign(C, { fundo: m.arquivo, fundoNome: m.nome, cols: m.cols, rows: m.rows, nv: '', des: semImportados(C.des) }); mudou('mesa'); mesa.enquadrar(); });
    if (d.m === 'mapa-meu') $('#arquivo-fundo').click();
    if (d.m === 'mapa-vtt') $('#arquivo-vtt').click();
    if (d.m === 'tirar-fundo') { C.fundo = ''; C.fundoNome = ''; mudou('mesa'); }
    if (d.tex) { C.tex = d.tex; mudou('mesa'); }
    if (d.vis) { C.vis = d.vis !== 'off'; C.visR = d.vis === 'escuro' ? (Number(C.visR) || 3) : 0; mudou('mesa'); }
    if (d.visr) { C.visR = Number(d.visr); mudou('mesa'); }
    if (d.nevoa) { C.nevoa = !C.nevoa; mudou('mesa'); }
    if (d.m === 'cena-salvar') {
      const nome = $('#cena-nome').value.trim() || `Cena ${estado.cenas.length + 1}`;
      const cena = { id: novoId('c'), nome, cfg: JSON.parse(JSON.stringify(C)) };
      await separarImagens([cena]);
      estado.cenas.push(cena);
      mudou('cenas'); D.avisar(`Cena "${nome}" guardada`);
    }
    if (d.cenaUsar) {
      const c = estado.cenas.find(x => x.id === d.cenaUsar), cfg = JSON.parse(JSON.stringify(c.cfg)), id = idDaImagem(cfg.fundo);
      if (id) {
        cfg.fundo = await lerImagem(id) || await D.baixarImagem?.(id);
        if (!cfg.fundo) { D.avisar('A imagem dessa cena não está neste aparelho. Conecte-se à internet, entre na sua conta e tente de novo.'); return; }
      }
      estado.mesa = normalizarMapa(cfg); mesa.selecionar([]); mudou('mesa'); mesa.enquadrar(); D.avisar(`Cena "${c.nome}" no mapa`);
    }
    if (d.cenaApagar) {
      if (!confirmar(b)) return;
      const id = idDaImagem(estado.cenas.find(x => x.id === d.cenaApagar)?.cfg.fundo);
      estado.cenas = estado.cenas.filter(x => x.id !== d.cenaApagar);
      if (id) porNoLixo(estado, id);
      mudou('cenas');
    }
    if (d.m === 'limpar-tokens') { if (!confirmar(b)) return; C.tokens = []; mesa.selecionar([]); mudou('mesa'); }
  });
  $('#aba-montar').addEventListener('change', (e) => {
    const k = e.target.dataset.cfg; if (!k) return;
    const C = estado.mesa;
    let v = Number(e.target.value);
    if (k === 'm') v = Math.max(0.1, v || 1.5); else v = Math.max(5, Math.min(MAX_CASAS, Math.round(v) || 20));
    C[k] = v;
    if (k !== 'm') { C.nv = ''; trazerTokens(C); mesa.enquadrar(); }
    mudou('mesa');
  });
  $('#aba-montar').addEventListener('input', (e) => { if (e.target.id === 'notas-mestre') { estado.notas = e.target.value; mudou('notas'); } });
  $('#arquivo-fundo').addEventListener('change', async (e) => {
    const arq = e.target.files[0]; e.target.value = '';
    if (!arq) return;
    const src = await imagemDeFundo(arq);
    Object.assign(estado.mesa, { fundo: src, fundoNome: arq.name, nv: '', des: semImportados(estado.mesa.des) });
    mudou('mesa'); mesa.enquadrar();
  });

  // ---------- mapa com paredes (Universal VTT) ----------
  $('#arquivo-vtt').addEventListener('change', async (e) => {
    const arq = e.target.files[0]; e.target.value = '';
    if (!arq) return;
    D.avisar('Lendo o mapa…');
    let m, src = '';
    try { m = lerMapaVtt(await arq.text()); } catch (x) { D.avisar(x.message); return; }
    try {
      if (m.imagem) src = await imagemDeFundo(new Blob([Uint8Array.from(atob(m.imagem), c => c.charCodeAt(0))]));
    } catch { D.avisar('Não deu para abrir a imagem desse mapa. Exporte de novo com uma imagem menor.'); return; }
    confirmarVtt(m, src, arq.name.replace(/\.[^.]+$/, ''));
  });
  function confirmarVtt(m, src, nome) {
    const n = (q, um, varios) => `${q} ${q === 1 ? um : varios}`;
    const vis = !m.paredes.length && !m.objetos.length ? 'off' : m.escuro ? 'escuro' : 'claro';
    const j = janela(`<div class="janela-topo"><h2>Importar mapa</h2><button data-fechar-janela aria-label="Fechar">✕</button></div>
      ${src ? `<img src="${src}" alt="" style="display:block;max-width:100%;max-height:38vh;margin:0 auto 10px">` : '<p class="ajuda">Esse arquivo veio sem imagem. As paredes aparecem sobre o chão.</p>'}
      <p id="vtt-resumo"><b>${esc(nome)}</b><br>${m.cols}×${m.rows} casas, ${n(m.paredes.length + m.objetos.length, 'trecho de parede', 'trechos de parede')}, ${n(m.portas.length, 'porta ou janela', 'portas e janelas')} e ${n(m.luzes.length, 'luz', 'luzes')}.</p>
      ${m.reduzido ? '<p class="ajuda">O mapa tem paredes demais. As menores ficaram de fora.</p>' : ''}
      ${m.objetos.length ? '<label class="caixa"><input type="checkbox" id="vtt-objetos" checked> Móveis e objetos também bloqueiam a visão</label>' : ''}
      <label class="rot">O que os jogadores veem<select id="vtt-visao">
        ${[['off', 'O mapa inteiro'], ['claro', 'Só o que os heróis enxergam, em lugar claro'], ['escuro', 'Só o que os heróis enxergam, em lugar escuro']].map(([v, l]) => `<option value="${v}" ${v === vis ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <p class="ajuda">Os tokens continuam no mapa. A imagem, as paredes e os desenhos de agora são trocados. Para não perder, guarde a cena antes.</p>
      <div class="linha-acoes"><button class="primario" id="vtt-usar">Usar este mapa</button><button data-fechar-janela>Cancelar</button></div>`, { largura: 560 });
    j.el.querySelector('#vtt-usar').addEventListener('click', () => {
      const v = j.el.querySelector('#vtt-visao').value, C = estado.mesa;
      Object.assign(C, {
        cols: m.cols, rows: m.rows, fundo: src, fundoNome: nome, nv: '', vis: v !== 'off', visR: v === 'escuro' ? (Number(C.visR) || 3) : 0,
        des: desenhosDoVtt(m, { objetos: j.el.querySelector('#vtt-objetos')?.checked }),
      });
      trazerTokens(C);
      j.fechar(); mudou('mesa'); mesa.enquadrar(); D.avisar(`Mapa "${nome}" importado`);
    });
  }

  // ---------- token selecionado ----------
  function renderPainelToken() {
    const el = $('#painel-token'), L = mesa.selecionados;
    if (!L.length) { el.hidden = true; return; }
    el.hidden = false;
    const pac = D.pacoteAtivo(), conds = pac?.condicoes || [];
    if (L.length > 1 && D.jogador?.()) {
      el.innerHTML = `<div class="linha-topo"><h3>${L.length} tokens</h3><button data-tk="fechar" aria-label="Fechar">✕</button></div><p class="ajuda">${L.map(t => esc(t.nome)).join(', ')}</p>`;
      return;
    }
    if (L.length > 1) {
      el.innerHTML = `<div class="linha-topo"><h3>${L.length} tokens</h3><button data-tk="fechar" aria-label="Fechar">✕</button></div>
        <p class="ajuda">${L.map(t => esc(t.nome)).join(', ')}</p>
        <div class="linha"><input type="number" id="tk-valor" placeholder="Valor" style="width:80px"><button data-tk="dano">Dano em todos</button><button data-tk="cura">Curar todos</button></div>
        ${conds.length ? `<label>Condição em todos<div class="chips">${conds.map(c => `<button class="chip" data-tk-cond-todos="${esc(c.id)}">${esc(c.nome)}</button>`).join('')}</div></label>` : ''}
        <div class="linha"><button data-tk="esconder">Esconder</button><button data-tk="mostrar">Mostrar</button><button class="perigo" data-tk="remover">Tirar do mapa</button></div>`;
      return;
    }
    const t = L[0], p = t.cid && personagem(t.cid), vida = vidaDoToken(t), ativos = condicoesDoToken(t).map(c => c.id);
    if (D.podeMexer && !D.podeMexer(t)) {
      const cs = condicoesDoToken(t);
      el.innerHTML = `<div class="linha-topo"><h3>${esc(t.nome)}</h3><button data-tk="fechar" aria-label="Fechar">✕</button></div>
        ${cs.length ? `<p class="ajuda">${cs.map(c => esc(c.nome)).join(', ')}</p>` : ''}<p class="ajuda">Esse token é de outra pessoa.</p>`;
      return;
    }
    const outro = mesa.selecionados.length === 1 && estado.mesa.tokens.find(x => x.id !== t.id && x.lado !== t.lado && x.lado !== 'neutro');
    el.innerHTML = `<div class="linha-topo">
        <button class="retrato-token" data-tk="img" title="Trocar imagem">${t.img ? `<img src="${esc(t.img)}" alt="">` : '◉'}</button>
        <input data-tkc="nome" value="${esc(t.nome)}" aria-label="Nome do token">
        <button data-tk="fechar" aria-label="Fechar">✕</button></div>
      ${vida ? `<div class="vida-token"><span>${esc(vida.nome)} <b>${vida.atual}</b> / ${vida.max}</span>
        <div class="linha"><input type="number" id="tk-valor" placeholder="Valor" style="width:72px"><button data-tk="dano">Dano</button><button data-tk="cura">Cura</button></div></div>`
        : `<div class="linha"><input type="number" id="tk-pvmax" placeholder="Vida máxima" style="flex:1"><button data-tk="dar-vida">Dar vida</button></div>`}
      ${conds.length ? `<label>Condições<div class="chips">${conds.map(c => `<button class="chip ${ativos.includes(c.id) ? 'ligado' : ''}" data-tk-cond="${esc(c.id)}" title="${esc(c.efeito || '')}">${esc(c.nome)}</button>`).join('')}</div></label>` : ''}
      <div class="linha">
        <label>Lado<select data-tkc="lado">${[['heroi', 'Herói'], ['inimigo', 'Inimigo'], ['neutro', 'Neutro']].map(([v, l]) => `<option value="${v}" ${t.lado === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>Tamanho<select data-tkc="tam">${[1, 2, 3, 4].map(n => `<option ${n === t.tam ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      </div>
      <label>Borda<div class="cores">${CORES.map(c => `<button class="cor ${t.cor === c ? 'ligado' : ''}" style="background:${c}" data-tk-cor="${c}" aria-label="Cor ${c}"></button>`).join('')}</div></label>
      <label>Personagem<select data-tkc="cid"><option value="">nenhum</option>${estado.personagens.map(q => `<option value="${esc(q.id)}" ${q.id === t.cid ? 'selected' : ''}>${esc(q.nome)}</option>`).join('')}</select></label>
      <label>Aura<div class="chips">${[0, 1, 2, 3, 4, 6].map(n => `<button class="chip ${(t.aura?.r || 0) === n ? 'ligado' : ''}" data-tk-aura="${n}">${n ? n + (n === 1 ? ' casa' : ' casas') : 'Sem aura'}</button>`).join('')}</div></label>
      ${t.aura?.r ? `<div class="linha"><label class="caixa"><input type="checkbox" data-tk-luz ${t.aura.luz ? 'checked' : ''}> É luz (tocha, lanterna)</label>
        <input type="color" data-tk-aura-cor value="${esc(t.aura.cor || '#ffd34d')}" aria-label="Cor da aura"></div>` : ''}
      ${D.jogador?.() ? '' : `<label class="caixa"><input type="checkbox" data-tkc="oculto" ${t.oculto ? 'checked' : ''}> Esconder dos jogadores</label>`}
      ${outro ? `<p class="ajuda">Cobertura até ${esc(outro.nome)}: <b>${({ nenhuma: 'nenhuma', meia: 'meia', tres_quartos: 'três quartos', total: 'total' })[cobertura(t, outro, paredesDe(estado.mesa.des))]}</b></p>` : ''}
      ${ataquesDe(t).length ? `<label>Atacar<div class="chips">${ataquesDe(t).map((a, i) => `<button class="chip" data-tk-atk="${i}" title="${esc(a.ataque)}${a.dano ? ' · dano ' + esc(a.dano) : ''}${a.alcance ? ' · ' + a.alcance + ' m' : ''}">${esc(a.nome)}${a.municao && p ? ` (${p.municao?.[a.municao] ?? 0})` : ''}</button>`).join('')}</div></label>` : ''}
      <div class="linha">${p ? '<button data-tk="ficha">Abrir ficha</button>' : ''}<button data-tk="combate">Pôr no combate</button><button class="perigo" data-tk="remover">Tirar</button></div>`;
  }

  function aplicarVida(t, delta, secreta = false) {
    if (D.vidaDeOutro?.(t)) { // na mesa online, quem muda a vida dos outros é o aparelho do mestre
      if (delta < 0) D.pedirDano(t, -delta, secreta); else if (delta > 0) D.avisar('Só o mestre ou o dono pode curar esse token');
      return;
    }
    const p = t.cid && personagem(t.cid);
    const v = vidaDoToken(t);
    if (!v) return;
    const novo = Math.max(0, Math.min(v.max, v.atual + delta));
    if (p) { const rec = recursoVida(D.pacoteDe(p)); p.recursos[rec.id] = novo; mudou('personagens'); }
    else { t.pv = novo; mudou('mesa'); }
    D.postar({ tipo: 'sistema', texto: `${nomeNoChat(t)} ${delta < 0 ? 'levou ' + -delta + ' de dano' : 'recuperou ' + delta} (${novo}/${v.max})${novo === 0 ? ' e caiu!' : ''}` }, secreta);
  }
  // dano que um jogador causou, chegando ao mestre
  function receberDano({ tid, valor, secreta }) {
    const t = estado.mesa.tokens.find(x => x.id === tid);
    if (t && valor > 0) aplicarVida(t, -valor, !!secreta); // ataque secreto: o texto do dano fica só com o mestre
  }
  function alternarCond(t, id, forcar) {
    const p = t.cid && personagem(t.cid), alvo = p || t;
    alvo.condicoes = alvo.condicoes || [];
    const tem = alvo.condicoes.includes(id), quer = forcar ?? !tem;
    if (quer && !tem) alvo.condicoes.push(id);
    if (!quer && tem) alvo.condicoes = alvo.condicoes.filter(c => c !== id);
    mudou(p ? 'personagens' : 'mesa');
  }

  $('#painel-token').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const L = mesa.selecionados, t = L[0], d = b.dataset;
    if (!t) return;
    const valor = Math.abs(Number($('#tk-valor')?.value) || 0);
    if (d.tk === 'fechar') mesa.selecionar([]);
    if (d.tk === 'img') escolherImagem((src) => { t.img = src; const p = t.cid && personagem(t.cid); if (p) { p.retrato = src; mudou('personagens'); } mudou('mesa'); renderPainelToken(); }, { busca: t.nome });
    if (d.tk === 'dano' && valor) L.forEach(x => aplicarVida(x, -valor));
    if (d.tk === 'cura' && valor) L.forEach(x => aplicarVida(x, valor));
    if (d.tk === 'dar-vida') { const n = Math.abs(Number($('#tk-pvmax').value) || 0); if (n) { t.pvMax = n; t.pv = n; mudou('mesa'); } }
    if (d.tkCond) alternarCond(t, d.tkCond);
    if (d.tkCondTodos) { const algumSem = L.some(x => !condicoesDoToken(x).some(c => c.id === d.tkCondTodos)); L.forEach(x => alternarCond(x, d.tkCondTodos, algumSem)); }
    if (d.tkCor) { t.cor = d.tkCor; mudou('mesa'); }
    if (d.tkAura !== undefined) { const r = Number(d.tkAura); t.aura = r ? { r, cor: t.aura?.cor || '#ffd34d', luz: !!t.aura?.luz } : null; mudou('mesa'); }
    if (d.tk === 'esconder' || d.tk === 'mostrar') { L.forEach(x => { x.oculto = d.tk === 'esconder'; }); mudou('mesa'); }
    if (d.tk === 'ficha') D.abrirFicha(t.cid);
    if (d.tkAtk !== undefined) { atacando = { tid: t.id, ataque: ataquesDe(t)[Number(d.tkAtk)] }; usarModo('alvo'); $('#dica-mesa').textContent = `Toque no alvo de ${atacando.ataque.nome}. Esc cancela.`; D.avisar(`Toque no alvo de ${atacando.ataque.nome}`); return; }
    if (d.tk === 'combate') { L.forEach(entrarNoCombate); $('[data-aba="combate"]').click(); }
    if (d.tk === 'remover') mesa.removerTokens(L.map(x => x.id));
    renderPainelToken();
  });
  $('#painel-token').addEventListener('change', (e) => {
    const t = mesa.selecionados[0]; if (!t) return;
    const el = e.target, k = el.dataset.tkc;
    if (k === 'nome') { t.nome = el.value.trim() || t.nome; }
    else if (k === 'tam') { t.tam = Number(el.value); t.x = Math.min(t.x, estado.mesa.cols - t.tam); t.y = Math.min(t.y, estado.mesa.rows - t.tam); }
    else if (k === 'cid') { t.cid = el.value || null; const p = t.cid && personagem(t.cid); if (p) { t.nome = p.nome; t.lado = 'heroi'; if (p.retrato) t.img = p.retrato; } }
    else if (k === 'oculto') t.oculto = el.checked;
    else if (k === 'lado') t.lado = el.value;
    else if ('tkLuz' in el.dataset) t.aura.luz = el.checked;
    else if ('tkAuraCor' in el.dataset) t.aura.cor = el.value;
    else return;
    mudou('mesa');
    renderPainelToken();
  });

  // ---------- ataques pelo mapa ----------
  const ZERO = new Proxy({}, { has: () => true, get: () => 0 });
  function ataquesDe(t) {
    const p = t.cid && personagem(t.cid);
    if (p) return D.pacoteDe(p).ficha.ataques || [];
    if (t.ataque) return [{ nome: 'Ataque', ataque: t.ataque, dano: t.dano || '' }];
    return [];
  }
  function varsDe(t) { const p = t?.cid && personagem(t.cid); return p ? calcularFicha(D.pacoteDe(p), p) : null; }
  function distanciaCasasEntre(a, b) {
    const sa = a.tam || 1, sb = b.tam || 1;
    const dx = Math.max(0, b.x - (a.x + sa - 1), a.x - (b.x + sb - 1));
    const dy = Math.max(0, b.y - (a.y + sa - 1), a.y - (b.y + sb - 1));
    return Math.max(dx, dy);
  }
  function atacar(tid, atk, alvo) {
    const a = estado.mesa.tokens.find(x => x.id === tid); if (!a || !atk) return;
    if (alvo.id === a.id) { D.avisar('Escolha outro token como alvo'); return; }
    const p = a.cid && personagem(a.cid), pac = p ? D.pacoteDe(p) : D.pacoteAtivo(), cb = pac?.combate || {};
    const va = varsDe(a) || ZERO, vb = varsDe(alvo);
    // alcance
    const casas = distanciaCasasEntre(a, alvo), metros = casas * (Number(estado.mesa.m) || 1.5);
    if (atk.alcance && metros > Number(atk.alcance) + 1e-6) { D.avisar(`${alvo.nome} está a ${metros.toLocaleString('pt-BR')} m. ${atk.nome} alcança ${atk.alcance} m.`); return; }
    // cobertura
    const cob = cobertura(a, alvo, paredesDe(estado.mesa.des)), bonus = cb.cobertura?.[cob];
    if (bonus === 'impede') { D.avisar(`${alvo.nome} está atrás de uma parede: sem linha de tiro.`); return; }
    // munição e custo
    if (atk.municao && p) {
      if (!((p.municao?.[atk.municao] ?? 0) > 0)) { D.avisar(`Sem munição: ${atk.municao}`); return; }
    }
    for (const [r, n] of Object.entries(atk.custo || {})) if (p && (Number(p.recursos[r]) || 0) < n) { D.avisar(`Falta ${r} para ${atk.nome}`); return; }
    if (atk.municao && p) p.municao[atk.municao]--;
    for (const [r, n] of Object.entries(atk.custo || {})) if (p) p.recursos[r] = (Number(p.recursos[r]) || 0) - n;

    let ra;
    try { ra = rolar(atk.ataque, va); } catch (e) { D.avisar(e.message); return; }
    const cx = contextoDados(ra), natural = cx.natural;
    const defBase = vb ? vb[cb.defesa] : alvo.defesa;
    const defesa = defBase === undefined ? null : Number(defBase) + (Number(bonus) || 0);
    const ev = (f, ctx, padrao) => { try { return f ? avaliar(f, ctx).total : padrao; } catch { return padrao; } };
    const critico = !!ev(cb.critico, { ...cx, ataque: ra.total }, 0);
    const falha = !!ev(cb.falha_critica, { ...cx, ataque: ra.total }, 0);
    const acertou = falha ? false : defesa === null ? true : !!ev(cb.acerto || 'ataque >= defesa', { ...cx, ataque: ra.total, defesa, critico: critico ? 1 : 0 }, ra.total >= defesa);
    const detalhes = ra.rolagens.map(descrever);
    let resultado = '', danoFinal = null, dadosDoDano = [];
    if (acertou && atk.dano) {
      try {
        const rd = rolar(atk.dano, { ...va, ataque_total: ra.total, ataque_maior: cx.maior, ataque_menor: cx.menor, ataque_d1: cx.d1 ?? 0, ataque_d2: cx.d2 ?? 0, ataque_natural: natural, ataque_critico: critico ? 1 : 0 });
        dadosDoDano = rd.rolagens;
        detalhes.push('dano: ' + rd.rolagens.map(descrever).join(' + ') + ` = ${rd.total}`);
        let dano = rd.total;
        if (critico && cb.dano_critico) dano = ev(cb.dano_critico, { dano }, dano);
        const armadura = vb ? Number(vb[cb.armadura]) || 0 : Number(alvo.armadura) || 0;
        const final = Math.max(0, Math.round(ev(cb.dano || 'dano', { dano, armadura }, dano)));
        resultado = `Acertou${critico ? ' (crítico!)' : ''}: ${final} de dano${armadura ? ` (armadura ${armadura})` : ''}.`;
        danoFinal = final;
      } catch (e) { resultado = 'Acertou, mas o dano não rolou: ' + e.message; }
    } else resultado = acertou ? 'Acertou.' : falha ? 'Falha crítica.' : `Errou${defesa !== null ? ` (defesa ${defesa})` : ''}.`;
    D.postar({ tipo: 'rolagem', autor: nomeNoChat(a), rotulo: `${atk.nome} em ${nomeNoChat(alvo)}${cob !== 'nenhuma' ? ' · cobertura ' + ({ meia: 'meia', tres_quartos: 'três quartos' })[cob] : ''}`,
      expressao: atk.ataque, total: ra.total, detalhes: [...detalhes, resultado], marca: critico ? 'critico' : acertou ? '' : 'falha', dados3d: codificar(ra.rolagens, dadosDoDano) });
    if (danoFinal !== null && (vidaDoToken(alvo) || D.vidaDeOutro?.(alvo))) aplicarVida(alvo, -danoFinal, D.modoSecreto()); // a vida muda para todos; o texto segue a rolagem
    mudou('personagens'); mudou('mesa');
  }

  // ---------- combate (iniciativa e vez) ----------
  const CB = () => estado.combate;
  function entrarNoCombate(t) {
    if (CB().parts.some(p => p.tid === t.id)) return;
    CB().parts.push({ id: novoId('p'), tid: t.id, nome: t.nome, ini: null });
  }
  function rolarIniciativa(part) {
    const t = estado.mesa.tokens.find(x => x.id === part.tid);
    const p = t?.cid && personagem(t.cid), pac = p ? D.pacoteDe(p) : D.pacoteAtivo();
    const formula = pac?.combate?.iniciativa || '1d20';
    try {
      const r = rolar(formula, p ? calcularFicha(pac, p) : new Proxy({}, { has: () => true, get: () => 0 }));
      part.ini = r.total;
    } catch { part.ini = rolar('1d20').total; }
  }
  function ordenar() {
    const menor = D.pacoteAtivo()?.combate?.ordem === 'menor_primeiro';
    CB().parts.sort((a, b) => menor ? (a.ini ?? 99) - (b.ini ?? 99) : (b.ini ?? -99) - (a.ini ?? -99));
  }
  function renderCombate() {
    const cb = CB(), atual = cb.parts[cb.vez];
    $('#aba-combate').innerHTML = `
      <section class="bloco"><h3>Iniciativa${cb.ativo ? ` · rodada ${cb.rodada}` : ''}</h3>
        <div class="linha-acoes">
          <button data-c="todos">Pôr todos do mapa</button>
          <button data-c="rolar" ${cb.parts.length ? '' : 'disabled'}>Rolar iniciativa</button>
          ${cb.ativo ? '<button class="primario" data-c="proximo">Próximo ▶</button><button data-c="fim">Encerrar</button>'
            : `<button class="primario" data-c="comecar" ${cb.parts.length ? '' : 'disabled'}>Começar combate</button>`}
        </div>
        <ol class="iniciativa">${cb.parts.map((p, i) => {
          const t = estado.mesa.tokens.find(x => x.id === p.tid), v = t && vidaDoToken(t);
          return `<li class="${cb.ativo && i === cb.vez ? 'vez' : ''} ${v && v.atual <= 0 ? 'caido' : ''}">
            <input type="number" data-ini="${esc(p.id)}" value="${p.ini ?? ''}" placeholder="–" aria-label="Iniciativa de ${esc(p.nome)}">
            <span class="nome">${esc(t?.nome || p.nome)}${v ? `<span class="sub">${esc(v.nome)} ${v.atual}/${v.max}</span>` : ''}</span>
            <button data-c-sel="${esc(p.tid)}" title="Mostrar no mapa">◎</button>
            <button class="perigo" data-c-tirar="${esc(p.id)}" aria-label="Tirar do combate">✕</button></li>`;
        }).join('') || '<li class="ajuda">Selecione tokens e use "Pôr no combate", ou "Pôr todos do mapa".</li>'}</ol>
      </section>`;
    const vez = $('#vez');
    vez.hidden = !(cb.ativo && atual);
    const minha = !!atual && !!D.jogador?.() && D.minhaVez(atual);
    vez.classList.toggle('minha', minha);
    if (cb.ativo && atual) vez.innerHTML = `Rodada ${cb.rodada} · ${minha ? 'Sua vez:' : 'Vez de'} <b>${esc(atual.nome)}</b> <button data-c="proximo">Próximo ▶</button>`;
  }
  async function acaoCombate(e) {
    const b = e.target.closest('button'); if (!b) return;
    const cb = CB(), d = b.dataset;
    if (d.c === 'todos') estado.mesa.tokens.filter(t => !t.oculto || true).forEach(entrarNoCombate);
    if (d.c === 'rolar') { cb.parts.forEach(p => { if (p.ini == null) rolarIniciativa(p); }); ordenar(); D.postar({ tipo: 'sistema', texto: 'Iniciativa: ' + cb.parts.map(p => `${nomeNaVez(p)} ${p.ini}`).join(', ') }); }
    if (d.c === 'comecar') { cb.parts.forEach(p => { if (p.ini == null) rolarIniciativa(p); }); ordenar(); cb.ativo = true; cb.rodada = 1; cb.vez = 0; anunciarVez(); }
    if (d.c === 'proximo' && cb.parts.length) { cb.vez++; if (cb.vez >= cb.parts.length) { cb.vez = 0; cb.rodada++; } anunciarVez(); }
    if (d.c === 'fim') { cb.ativo = false; cb.parts = []; cb.vez = 0; cb.rodada = 1; D.postar({ tipo: 'sistema', texto: 'Fim do combate.' }); }
    if (d.cTirar) { const i = cb.parts.findIndex(p => p.id === d.cTirar); cb.parts.splice(i, 1); if (cb.vez >= cb.parts.length) cb.vez = 0; }
    if (d.cSel) { mesa.selecionar([d.cSel]); return; }
    mudou('combate');
  }
  const nomeNaVez = (p) => { const t = estado.mesa.tokens.find(x => x.id === p.tid); return t?.oculto ? nomeNoChat(t) : p.nome; };
  function anunciarVez() {
    const p = CB().parts[CB().vez]; if (!p) return;
    D.postar({ tipo: 'sistema', texto: `Rodada ${CB().rodada}: vez de ${nomeNaVez(p)}.` });
    if (p.tid) mesa.selecionar([p.tid]);
  }
  $('#aba-combate').addEventListener('click', acaoCombate);
  $('#vez').addEventListener('click', acaoCombate);
  $('#aba-combate').addEventListener('change', (e) => {
    const id = e.target.dataset.ini; if (!id) return;
    const p = CB().parts.find(x => x.id === id); p.ini = e.target.value === '' ? null : Number(e.target.value);
    const atual = CB().parts[CB().vez]; ordenar(); CB().vez = Math.max(0, CB().parts.indexOf(atual));
    mudou('combate');
  });

  // monstro do manual vai para o mapa como inimigo, com vida
  function colocarMonstro(m) {
    escolherImagem((src) => {
      const t = mesa.adicionarToken({ nome: m.nome, lado: 'inimigo', img: src, pvMax: Number(m.vida) || 0, pv: Number(m.vida) || 0, defesa: m.defesa, armadura: m.armadura || 0, ataque: m.ataque || '', dano: m.dano || '' });
      mesa.selecionar([t.id]);
    }, { busca: m.nome.split(' ')[0] });
  }

  function confirmar(botao) {
    if (botao.dataset.confirmando) return true;
    botao.dataset.confirmando = '1';
    const texto = botao.textContent;
    botao.textContent = 'Clique de novo para confirmar';
    setTimeout(() => { delete botao.dataset.confirmando; botao.textContent = texto; }, 3000);
    return false;
  }

  const digitando = (el) => { const a = document.activeElement; return a && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox'; };
  function aoMudar(tipo) {
    if (tipo === 'mesa' || tipo === 'personagens' || tipo === 'pacote') { mesa.desenhar(); if (!digitando($('#painel-token'))) renderPainelToken(); }
    if (['mesa', 'personagens', 'cenas'].includes(tipo) && !digitando($('#aba-montar'))) renderMontar();
    if (['combate', 'mesa', 'personagens'].includes(tipo)) renderCombate();
    if (tipo === 'mesa') renderOpcoes();
  }

  // mapa novo: guarda o atual como cena (se tiver algo) e começa outro, em branco ou de um mapa pronto
  function novoMapa(pronto) {
    const C = estado.mesa;
    if (C.tokens.length || C.des.length || C.fundo) {
      estado.cenas.push({ id: novoId('c'), nome: `Mapa guardado em ${new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`, cfg: JSON.parse(JSON.stringify(C)) });
      mudou('cenas');
    }
    const base = normalizarMapa({});
    const aplicar = (m) => {
      estado.mesa = m ? normalizarMapa({ ...base, fundo: m.arquivo, fundoNome: m.nome, cols: m.cols, rows: m.rows }) : base;
      mesa.selecionar([]); mudou('mesa'); mesa.enquadrar();
      D.avisar(m ? `Mapa novo: ${m.nome}` : 'Mapa novo em branco. O anterior ficou guardado em Cenas.');
    };
    if (pronto) escolherMapa(aplicar); else aplicar(null);
  }

  renderMontar(); renderCombate(); usarModo('mover');
  return { mesa, aoMudar, colocarMonstro, entrarNoCombate, novoMapa, receberDano };
}
