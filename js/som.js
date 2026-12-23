// Lumen: som da mesa. O mestre escolhe a música, o ambiente e os efeitos; todos ouvem.
// O volume geral é de cada pessoa e fica só no aparelho. Os arquivos estão em sons/ (veja scripts/gerar-sons.mjs).
import { estado, mudou } from './store.js';
import { NUVEM, aoMudarNuvem, souMestre, enviarSom } from './nuvem.js';
import { podeVibrar, vibrar } from './vez.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- regras (sem tela, testadas em tests/som.test.mjs) ----------
export const SILENCIO = { musica: '', ambiente: '', desdeM: 0, desdeA: 0, vm: 70, va: 60, efeitos: [] };
export const SOBRA = 0.25;                 // sobra de cada lado dos arquivos que repetem
const VALIDADE = 12 * 3600 * 1000;         // música esquecida ligada não toca na sessão seguinte
const MAX_EFEITOS = 6;
const ATRASO_AVISO = 1500;                 // aviso de vez que não conseguiu tocar até aqui já perdeu a graça

// o que veio da nuvem, conferido: ids que existem e volumes de 0 a 100
export function lerSom(x, catalogo, agora = Date.now()) {
  const existe = (grupo, id) => (catalogo[grupo].some(s => s.id === id) ? id : '');
  const vol = (v, padrao) => (Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : padrao);
  const hora = (h) => (Number.isFinite(h) ? h : 0);
  const velho = agora - hora(x?.em) > VALIDADE;
  return {
    musica: velho ? '' : existe('musicas', x?.musica), ambiente: velho ? '' : existe('ambientes', x?.ambiente),
    desdeM: hora(x?.desdeM), desdeA: hora(x?.desdeA), vm: vol(x?.vm, SILENCIO.vm), va: vol(x?.va, SILENCIO.va),
    efeitos: (Array.isArray(x?.efeitos) ? x.efeitos : []).filter(e => typeof e?.k === 'string' && existe('efeitos', e.id)).slice(-MAX_EFEITOS),
  };
}
// ponto da música em que a mesa está, para quem entra no meio
export const pontoDoLaco = (desde, dur, agora = Date.now()) => ((((agora - desde) / 1000) % dur) + dur) % dur;
export const comEfeito = (efeitos, id, k) => [...efeitos, { id, k }].slice(-MAX_EFEITOS);
// volume percebido: a metade do controle soa como a metade
export const ganho = (v) => (v / 100) ** 2;

// ---------- motor (Web Audio) ----------
function criarMotor(aoMudar) {
  let ctx = null, geral, volume = 0;
  const canais = {}, guardados = new Map();
  function ligar() {
    if (ctx) return ctx;
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* só no iPhone */ }
    ctx = new C();
    const no = (destino) => { const g = ctx.createGain(); g.connect(destino); return g; };
    geral = no(ctx.destination); geral.gain.value = volume;
    for (const c of ['musicas', 'ambientes', 'efeitos']) canais[c] = { saida: no(geral), id: '', no: null };
    ctx.addEventListener('statechange', aoMudar);
    return ctx;
  }
  const suave = (param, v, s = 0.08) => param.setTargetAtTime(v, ctx.currentTime, s);
  async function som(id) {
    const r = await fetch(`sons/${id}.mp3`); if (!r.ok) throw new Error(`sons/${id}.mp3: ${r.status}`);
    const dados = await r.arrayBuffer();
    return new Promise((ok, erro) => { ctx.decodeAudioData(dados, ok, erro); }); // o Safari antigo só aceita assim
  }
  // efeitos são curtos e ficam prontos na memória; músicas são grandes e só a atual fica
  function efeitoPronto(id) {
    if (!guardados.has(id)) { const p = som(id); guardados.set(id, p); p.catch(() => guardados.delete(id)); }
    return guardados.get(id);
  }
  function parar(canal, seg) {
    const a = canal.no; canal.no = null; if (!a) return;
    a.g.gain.setTargetAtTime(0, ctx.currentTime, seg / 4);
    a.fonte.stop(ctx.currentTime + seg * 1.5);
  }
  return {
    // o navegador só libera som depois de um toque da pessoa
    get bloqueado() { return !!ctx && ctx.state !== 'running'; },
    acordar() { if (ligar() && ctx.state !== 'running') ctx.resume().catch(() => {}); },
    volume(v) { volume = v; if (ctx) suave(geral.gain, v); },
    volumeCanal(c, v) { if (ctx) suave(canais[c].saida.gain, v, 0.2); },
    async repetir(c, id, dur, desde) {
      if (!id && !ctx) return;
      if (!ligar()) return;
      const canal = canais[c], chave = id ? `${id}@${desde}` : '';
      if (canal.id === chave) return;
      canal.id = chave;
      if (!id) { parar(canal, 1.5); return; }
      let buf;
      try { buf = await som(id); } catch (e) { if (canal.id === chave) canal.id = ''; throw e; }
      if (canal.id !== chave) return; // trocaram enquanto baixava
      parar(canal, 1.5);
      const fonte = ctx.createBufferSource(), g = ctx.createGain();
      fonte.buffer = buf; fonte.loop = true; fonte.loopStart = SOBRA; fonte.loopEnd = SOBRA + dur;
      g.gain.value = 0; suave(g.gain, 1, 0.4);
      fonte.connect(g); g.connect(canal.saida);
      fonte.start(0, SOBRA + pontoDoLaco(desde, dur));
      canal.no = { fonte, g };
    },
    async efeito(id) {
      if (!ligar() || ctx.state !== 'running') return; // bloqueado: não acumula para tocar tudo depois
      const buf = await efeitoPronto(id);
      const fonte = ctx.createBufferSource(); fonte.buffer = buf; fonte.connect(canais.efeitos.saida); fonte.start();
    },
    // aviso de vez: duas notas de sino feitas na hora, sem arquivo para baixar
    async aviso() {
      if (!ligar()) return;
      if (ctx.state !== 'running') {
        const pedido = Date.now();
        await ctx.resume().catch(() => {});
        if (ctx.state !== 'running' || Date.now() - pedido > ATRASO_AVISO) return;
      }
      const t0 = ctx.currentTime + 0.05;
      for (const [quando, nota] of [[0, 784], [0.18, 1175]]) for (const [parcial, forca, dura] of [[1, 0.5, 1.1], [2, 0.18, 0.6], [3, 0.08, 0.3]]) {
        const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + quando;
        o.frequency.value = nota * parcial;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(forca, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dura);
        o.connect(g); g.connect(geral); o.start(t); o.stop(t + dura);
      }
    },
    get tocando() { return Object.fromEntries(Object.entries(canais).map(([k, c]) => [k, c.no ? c.id.split('@')[0] : ''])); },
    get estado() { return ctx?.state || 'desligado'; },
  };
}

// ---------- tela ----------
export async function iniciarSom(D) {
  // D: { avisar }
  const botao = $('#btn-som'), painel = $('#painel-som');
  let catalogo;
  try { catalogo = await (await fetch('sons/sons.json')).json(); }
  catch (e) { console.warn('[som]', e); botao.hidden = true; return null; }
  const achar = (grupo, id) => catalogo[grupo].find(s => s.id === id);
  const meu = estado.som ||= { vol: 80, mudo: false };
  let S = { ...SILENCIO }, vistos = null; // vistos: efeitos que já tocaram ou que são de antes de eu entrar
  const motor = criarMotor(() => renderBotao());

  const falhou = (e) => { console.warn('[som]', e); D.avisar('Não consegui baixar o som. Confira a internet.'); };
  function aplicar() {
    motor.volume(meu.mudo ? 0 : ganho(meu.vol));
    for (const [c, id, desde] of [['musicas', S.musica, S.desdeM], ['ambientes', S.ambiente, S.desdeA]]) motor.repetir(c, id, achar(c, id)?.dur, desde).catch(falhou);
    motor.volumeCanal('musicas', ganho(S.vm)); motor.volumeCanal('ambientes', ganho(S.va));
    render();
  }

  // o mestre (ou quem joga sozinho no aparelho) muda o som da mesa
  function mudar(novo) {
    if (!souMestre()) return;
    S = { ...S, ...novo };
    aplicar();
    if (NUVEM.mesa) enviarSom(S);
  }
  const trocar = (campo, hora, id) => mudar({ [campo]: S[campo] === id ? '' : id, [hora]: Date.now() });
  function efeito(id) {
    motor.acordar();
    motor.efeito(id).catch(falhou);
    const k = Math.random().toString(36).slice(2, 10);
    vistos?.add(k);
    mudar({ efeitos: comEfeito(S.efeitos, id, k) });
  }

  aoMudarNuvem((ev) => {
    if (ev === 'vai-abrir-mesa' || ((ev === 'mesa' || ev === 'conta') && !NUVEM.mesa && vistos)) { S = { ...SILENCIO }; vistos = null; aplicar(); return; }
    if (ev === 'mesa' || ev === 'conta') { render(); return; }
    if (typeof ev !== 'object' || !('som' in ev)) return;
    S = lerSom(ev.som, catalogo);
    // ao entrar (ou voltar da falta de internet), os efeitos que já passaram não tocam
    const novos = vistos && !ev.antigo ? S.efeitos.filter(e => !vistos.has(e.k)) : [];
    vistos = new Set([...(vistos || []), ...S.efeitos.map(e => e.k)]);
    novos.forEach(e => motor.efeito(e.id).catch(falhou));
    aplicar();
  });

  function renderBotao() {
    const pede = motor.bloqueado && !!(S.musica || S.ambiente) && !meu.mudo;
    botao.classList.toggle('pede', pede);
    botao.classList.toggle('ativo', !pede && !!(S.musica || S.ambiente));
    $('b', botao).textContent = meu.mudo || !meu.vol ? '🔇' : '🔊';
    $('span', botao).textContent = pede ? 'Ouvir a mesa' : 'Som';
  }
  function render() {
    renderBotao();
    if (painel.hidden || painel.querySelector('input:active')) return; // não troca o controle no meio do arraste
    const manda = souMestre(), foco = document.activeElement?.dataset?.som;
    const nome = (g, id) => { const s = achar(g, id); return s ? `${s.icone} ${s.nome}` : ''; };
    const grade = (g, atual) => `<div class="som-grade">${catalogo[g].map(s => `<button data-som="${g}|${esc(s.id)}" ${g === 'efeitos' ? '' : `aria-pressed="${s.id === atual}"`}><b aria-hidden="true">${s.icone}</b>${esc(s.nome)}</button>`).join('')}</div>`;
    const controle = (k, rotulo, v) => `<label class="som-vol">${rotulo}<input type="range" min="0" max="100" step="5" value="${v}" data-som="${k}"></label>`;
    const chave = (k, rotulo) => `<button data-som="${k}" aria-pressed="${meu[k] !== false}">${meu[k] !== false ? '✓ ' : ''}${rotulo}</button>`;
    painel.innerHTML = `<div class="linha-topo"><h3>Som da mesa</h3><button data-som="fechar" aria-label="Fechar">✕</button></div>
      <div class="som-meu">${controle('vol', 'Volume só para você', meu.vol)}<button data-som="mudo" aria-pressed="${meu.mudo}">${meu.mudo ? 'Ligar o som' : 'Silenciar'}</button></div>
      ${manda ? `<h4>Música</h4>${grade('musicas', S.musica)}${controle('vm', 'Volume da música', S.vm)}
        <h4>Ambiente</h4>${grade('ambientes', S.ambiente)}${controle('va', 'Volume do ambiente', S.va)}
        <h4>Efeitos</h4>${grade('efeitos')}
        <p class="ajuda">${NUVEM.mesa ? 'Todos na mesa ouvem o que você tocar.' : 'Numa mesa online, todos ouvem o que você tocar.'} Toque de novo para parar.</p>`
      : `<p>${[nome('musicas', S.musica), nome('ambientes', S.ambiente)].filter(Boolean).map(x => `Tocando: <b>${esc(x)}</b>`).join('<br>') || 'Nada tocando agora.'}</p>
        <p class="ajuda">O mestre escolhe a música e os efeitos.</p>`}
      <h4>Aviso da sua vez no combate</h4>
      <div class="som-aviso">${chave('avisoSom', 'Som')}${podeVibrar() ? chave('avisoVibra', 'Vibrar') : ''}<button data-som="testar">Testar</button></div>
      <p class="ajuda">Funciona nas mesas online, com o Lumen aberto na tela.${podeVibrar() ? '' : ' Este aparelho ou navegador não vibra.'}</p>`;
    if (foco) painel.querySelector(`[data-som="${foco}"]`)?.focus();
  }
  function abrir(sim) { painel.hidden = !sim; botao.setAttribute('aria-expanded', sim); render(); }

  botao.addEventListener('click', () => {
    if (botao.classList.contains('pede')) return; // esse toque já liberou o som
    abrir(painel.hidden);
  });
  painel.addEventListener('click', (e) => {
    const d = e.target.closest('button')?.dataset.som; if (!d) return;
    if (d === 'avisoSom' || d === 'avisoVibra') { meu[d] = meu[d] === false; mudou('som'); render(); return; }
    if (d === 'testar') {
      if (meu.avisoSom !== false) motor.aviso().catch(falhou);
      if (meu.avisoVibra !== false && podeVibrar()) vibrar();
      if (meu.avisoSom !== false && (meu.mudo || !meu.vol)) D.avisar('O som do Lumen está silenciado neste aparelho');
      return;
    }
    if (d === 'fechar') { abrir(false); botao.focus(); return; }
    if (d === 'mudo') { meu.mudo = !meu.mudo; mudou('som'); aplicar(); return; }
    motor.acordar();
    const [g, id] = d.split('|');
    if (g === 'musicas') trocar('musica', 'desdeM', id);
    if (g === 'ambientes') trocar('ambiente', 'desdeA', id);
    if (g === 'efeitos') efeito(id);
  });
  // enquanto arrasta, só o aparelho muda; ao soltar, vai para a mesa
  painel.addEventListener('input', (e) => {
    const k = e.target.dataset.som, v = Number(e.target.value);
    if (k === 'vol') { meu.vol = v; meu.mudo = false; motor.volume(ganho(v)); renderBotao(); }
    if (k === 'vm') motor.volumeCanal('musicas', ganho(v));
    if (k === 'va') motor.volumeCanal('ambientes', ganho(v));
  });
  painel.addEventListener('change', (e) => {
    const k = e.target.dataset.som;
    if (k === 'vol') { mudou('som'); render(); }
    if (k === 'vm' || k === 'va') mudar({ [k]: Number(e.target.value) });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !painel.hidden) abrir(false); });
  // qualquer toque na página libera o som que está esperando, e prepara o aviso de vez durante um combate
  for (const t of ['click', 'keydown']) document.addEventListener(t, () => { if (motor.bloqueado || (NUVEM.mesa && estado.combate?.ativo && meu.avisoSom !== false && !meu.mudo)) motor.acordar(); });
  motor.volume(meu.mudo ? 0 : ganho(meu.vol));
  render();
  return { motor, aviso: () => motor.aviso().catch(falhou), get som() { return S; } };
}
