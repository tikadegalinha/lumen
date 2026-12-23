// Lumen: aba "Online" (conta, mesas por código, convite, membros, sussurros e entregas).
import { estado, mudou } from './store.js';
import {
  NUVEM, aoMudarNuvem, souMestre, entrarGoogle, entrarEmail, criarConta, esqueciSenha, sair,
  criarMesa, entrarMesa, sairDaMesa, esquecerMesa, levarFicha, entregar, linkConvite,
} from './nuvem.js';
import { janela, escolherImagem } from './biblioteca.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ERROS = {
  'auth/invalid-credential': 'E-mail ou senha errados.',
  'auth/invalid-login-credentials': 'E-mail ou senha errados.',
  'auth/wrong-password': 'Senha errada.',
  'auth/user-not-found': 'Não existe conta com esse e-mail.',
  'auth/email-already-in-use': 'Já existe uma conta com esse e-mail. Use "Entrar".',
  'auth/weak-password': 'A senha precisa de pelo menos 6 caracteres.',
  'auth/invalid-email': 'Esse e-mail não parece válido.',
  'auth/popup-closed-by-user': 'A janela do Google foi fechada antes de terminar.',
  'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Libere pop-ups ou use e-mail e senha.',
  'auth/operation-not-supported-in-this-environment': 'Entrar com Google não funciona aqui. Use e-mail e senha.',
  'auth/unauthorized-domain': 'Este endereço não está autorizado no Firebase (Authentication › Settings › Authorized domains).',
  'auth/network-request-failed': 'Sem conexão com a internet.',
};
const msgErro = (e) => ERROS[e?.code] || e?.message || String(e);

export function iniciarOnline(D) {
  // D: { avisar, pacoteAtivo, irParaChat }
  const el = $('#aba-online');
  let ocupado = false;

  async function acao(f, ok) {
    if (ocupado) return;
    ocupado = true; render();
    try { await f(); if (ok) D.avisar(ok); }
    catch (e) { D.avisar(msgErro(e)); console.warn('[online]', e); }
    finally { ocupado = false; render(); }
  }

  function render() {
    if (el.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    if (NUVEM.erro === 'sem-config') {
      el.innerHTML = `<h3>Online</h3><p class="ajuda">O login ainda não foi ligado neste Lumen. Enquanto isso tudo fica salvo só neste aparelho.</p>
        <p class="ajuda">Quem publica o site precisa preencher <code>js/firebase-config.js</code> (o passo a passo está no README).</p>`;
      return;
    }
    if (NUVEM.erro === 'offline') { el.innerHTML = '<h3>Online</h3><p class="ajuda">Sem conexão com o servidor. O Lumen segue funcionando neste aparelho.</p>'; return; }
    if (!NUVEM.pronta) { el.innerHTML = '<p class="ajuda">Conectando…</p>'; return; }
    const dis = ocupado ? 'disabled' : '';
    const u = NUVEM.user;
    if (!u) {
      el.innerHTML = `<h3>Entrar</h3>
        <p class="ajuda">Com uma conta, suas fichas, bestiário, cenas e notas ficam salvos na nuvem, e você pode criar mesas e chamar os amigos por código.</p>
        <div class="linha-acoes"><button class="primario" data-on="google" ${dis}>Entrar com Google</button></div>
        <form id="form-login" class="form-online">
          <input id="on-email" type="email" placeholder="E-mail" autocomplete="email" required>
          <input id="on-senha" type="password" placeholder="Senha" autocomplete="current-password" required minlength="6">
          <input id="on-nome" placeholder="Seu nome (só para criar conta)" maxlength="30">
          <div class="linha-acoes">
            <button type="submit" ${dis}>Entrar</button>
            <button type="button" data-on="criar" ${dis}>Criar conta</button>
            <button type="button" data-on="esqueci" ${dis}>Esqueci a senha</button>
          </div>
        </form>`;
      return;
    }
    const topo = `<div class="conta-topo"><span>Conectado como <b>${esc(u.nome)}</b>${u.email ? `<br><small>${esc(u.email)}</small>` : ''}</span>
      <button data-on="sair" ${dis}>Sair da conta</button></div>`;
    const m = NUVEM.mesa;
    if (!m) {
      el.innerHTML = `${topo}
        <p class="ajuda">Suas fichas, bestiário, cenas e notas já estão salvos na sua conta.</p>
        <h3>Criar uma mesa</h3>
        <form id="form-criar" class="linha"><input id="on-nome-mesa" placeholder="Nome da mesa" maxlength="40" required style="flex:1"><button class="primario" ${dis}>Criar</button></form>
        <p class="ajuda">A mesa começa com o mapa e o combate que estão abertos agora. Você é o mestre.</p>
        <h3>Entrar numa mesa</h3>
        <form id="form-entrar" class="linha"><input id="on-codigo" placeholder="Código (6 letras)" maxlength="6" required style="flex:1;text-transform:uppercase"><button ${dis}>Entrar</button></form>
        <h3>Minhas mesas</h3>
        <ul class="lista">${NUVEM.mesas.map(x => `<li><span class="nome">${esc(x.nome)}<span class="sub">${x.papel === 'mestre' ? 'Mestre' : 'Jogador'} · ${esc(x.id)}</span></span>
          <button data-abrir-mesa="${esc(x.id)}" ${dis}>Abrir</button><button class="perigo" data-tirar-mesa="${esc(x.id)}" title="Tirar da lista" ${dis}>✕</button></li>`).join('') || '<li class="ajuda">Nenhuma mesa ainda.</li>'}</ul>`;
      return;
    }
    const mestre = souMestre();
    const meus = estado.personagens.filter(p => !p.dono || p.dono === u.uid);
    el.innerHTML = `${topo}
      <div class="mesa-online">
        <h3>${esc(m.nome)}</h3>
        <p>Código <b class="codigo">${esc(m.id)}</b> · você é ${mestre ? '<b>mestre</b>' : 'jogador'}${mestre ? '' : ` · mestre: ${esc(m.mestreNome || '')}`}</p>
        <div class="linha-acoes"><button class="primario" data-on="convite">Copiar convite</button><button data-on="sair-mesa" ${dis}>Sair da mesa</button></div>
      </div>
      <h3>Quem está na mesa</h3>
      <ul class="lista">${NUVEM.membros.map(x => `<li><span class="nome">${esc(x.nome)}${x.uid === m.mestre ? '<span class="sub">Mestre</span>' : ''}${x.uid === u.uid ? '<span class="sub">você</span>' : ''}</span>
        ${x.uid !== u.uid ? `<button data-sussurrar="${esc(x.nome)}">Sussurrar</button>${mestre ? `<button data-entregar="${esc(x.uid)}">Entregar</button>` : ''}` : ''}</li>`).join('')}</ul>
      <h3>Minhas fichas nesta mesa</h3>
      <ul class="lista">${meus.map(p => {
        const na = (p.mesas || []).includes(m.id);
        return `<li><span class="nome">${esc(p.nome)}</span><button class="${na ? 'ligado' : ''}" data-levar="${esc(p.id)}">${na ? 'Na mesa ✓' : 'Levar para a mesa'}</button></li>`;
      }).join('') || '<li class="ajuda">Crie um personagem na aba Fichas.</li>'}</ul>
      <p class="ajuda">Ficha levada para a mesa aparece para o mestre e muda ao vivo. Sussurros: <code>/w Nome mensagem</code> no chat. O botão <b>🔒 Secreta</b>, junto dos dados, esconde suas rolagens dos outros jogadores.</p>`;
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.on === 'google') acao(entrarGoogle, 'Conectado');
    if (d.on === 'criar') {
      const email = $('#on-email').value.trim(), senha = $('#on-senha').value, nome = $('#on-nome').value.trim() || estado.jogador || email.split('@')[0];
      if (!email || senha.length < 6) { D.avisar('Preencha e-mail e uma senha de 6 caracteres ou mais'); return; }
      acao(() => criarConta(email, senha, nome), 'Conta criada');
    }
    if (d.on === 'esqueci') {
      const email = $('#on-email').value.trim();
      if (!email) { D.avisar('Escreva seu e-mail primeiro'); return; }
      acao(() => esqueciSenha(email), 'Mandamos um e-mail para trocar a senha');
    }
    if (d.on === 'sair') acao(sair, 'Você saiu da conta');
    if (d.on === 'sair-mesa') acao(() => sairDaMesa(false), 'Você saiu da mesa');
    if (d.on === 'convite') {
      const link = linkConvite();
      navigator.clipboard?.writeText(`Entre na minha mesa no Lumen: ${link} (código ${NUVEM.mesa.id})`).then(() => D.avisar('Convite copiado'), () => D.avisar(link));
    }
    if (d.abrirMesa) acao(() => entrarMesa(d.abrirMesa), 'Mesa aberta');
    if (d.tirarMesa) {
      if (!b.dataset.confirmando) { b.dataset.confirmando = '1'; b.textContent = 'Confirmar'; setTimeout(() => render(), 3000); return; }
      acao(() => esquecerMesa(d.tirarMesa), 'Mesa tirada da lista');
    }
    if (d.sussurrar) { D.irParaChat(`/w ${d.sussurrar} `); }
    if (d.entregar) abrirEntrega(d.entregar);
    if (d.levar) {
      const p = estado.personagens.find(x => x.id === d.levar);
      if (p) acao(() => levarFicha(p, !(p.mesas || []).includes(NUVEM.mesa.id)));
    }
  });
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'form-login') {
      // lê antes: acao() redesenha o formulário e apaga o que foi digitado
      const email = $('#on-email').value.trim(), senha = $('#on-senha').value;
      acao(() => entrarEmail(email, senha), 'Conectado');
    }
    if (e.target.id === 'form-criar') {
      const nome = $('#on-nome-mesa').value.trim(); if (!nome) return;
      acao(async () => { const id = await criarMesa(nome, estado.pacoteAtivo); D.avisar(`Mesa criada. Código ${id}`); });
    }
    if (e.target.id === 'form-entrar') {
      const cod = $('#on-codigo').value.trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(cod)) { D.avisar('O código tem 6 letras ou números'); return; }
      acao(() => entrarMesa(cod), 'Você entrou na mesa');
    }
    document.activeElement?.blur?.();
  });

  // entrega: o mestre manda um texto e uma imagem só para um jogador (bilhete, item, pista)
  function abrirEntrega(paraUid) {
    const quem = NUVEM.membros.find(m => m.uid === paraUid);
    let img = '';
    const j = janela(`<div class="janela-topo"><h2>Entregar para ${esc(quem?.nome || '?')}</h2><button data-fechar-janela aria-label="Fechar">✕</button></div>
      <form id="form-entrega" class="form-online">
        <input id="ent-titulo" placeholder="Título (ex.: Carta selada)" maxlength="60" required>
        <textarea id="ent-texto" placeholder="Texto que só essa pessoa vai ver" rows="5"></textarea>
        <div class="linha"><button type="button" id="ent-img">Escolher imagem</button><span id="ent-img-nome" class="ajuda"></span></div>
        <div class="linha-acoes"><button class="primario">Entregar</button></div>
      </form>`, { largura: 520 });
    j.el.querySelector('#ent-img').addEventListener('click', () => escolherImagem((src) => {
      if (src.length > 700000) { D.avisar('Imagem grande demais para entregar. Escolha uma menor.'); return; }
      img = src; j.el.querySelector('#ent-img-nome').textContent = 'Imagem escolhida';
    }, { busca: '' }));
    j.el.querySelector('#form-entrega').addEventListener('submit', (e) => {
      e.preventDefault();
      const titulo = j.el.querySelector('#ent-titulo').value.trim(), texto = j.el.querySelector('#ent-texto').value.trim();
      entregar(paraUid, titulo, texto, img).then(() => D.avisar('Entregue'), (er) => D.avisar(msgErro(er)));
      j.fechar();
    });
  }

  // o que chega: entrega abre na tela de quem recebeu
  aoMudarNuvem((ev) => {
    if (typeof ev === 'object' && ev.entrega) mostrarEntrega(ev.entrega);
    else if (typeof ev === 'string' && ev.startsWith('erro:')) D.avisar(ev.slice(5));
    else render();
  });
  render();
  return { render, mostrarEntrega };
}

export function mostrarEntrega(x) {
  janela(`<div class="janela-topo"><h2>${esc(x.titulo || 'Entrega')}</h2><button data-fechar-janela aria-label="Fechar">✕</button></div>
    <p class="ajuda">De ${esc(x.autor || 'mestre')}, só para você.</p>
    ${x.img ? `<img class="entrega-img" src="${esc(x.img)}" alt="">` : ''}
    ${x.texto ? `<p style="white-space:pre-wrap">${esc(x.texto)}</p>` : ''}`, { largura: 560 });
}
