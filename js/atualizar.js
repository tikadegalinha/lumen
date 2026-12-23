// Lumen: botão Atualizar. Compara a versão aberta com a publicada e recarrega sem perder fichas nem a mesa.
// Só recarrega quando a pessoa toca no botão; sozinho, ele apenas avisa que há versão nova.
import { salvarJa } from './store.js';

const $ = (s) => document.querySelector(s);
const MINUTO = 60000;
const CHAVE_FEITO = 'lumen.atualizado';

export const versaoDoCache = (texto) => String(texto).match(/const VERSAO = '([^']+)'/)?.[1] || null;
// 'lumen-1.8.0-2' -> '1.8': o número que a pessoa conhece
export const versaoCurta = (v) => String(v).replace(/^lumen-/, '').replace(/-\d+$/, '').replace(/\.0$/, '');

// Espera o service worker novo guardar os arquivos. Se demorar, segue: a rede vem antes do cache.
async function trocarServiceWorker() {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return;
  await reg.update();
  const novo = reg.installing || reg.waiting;
  if (!novo || novo.state === 'activated') return;
  await new Promise((ok) => {
    const fim = setTimeout(ok, 20000);
    novo.addEventListener('statechange', () => { if (['activated', 'redundant'].includes(novo.state)) { clearTimeout(fim); ok(); } });
  });
}

export function iniciarAtualizar(D) {
  // D: { avisar(texto), antesDeRecarregar() -> código da mesa online aberta, ou null }
  const atual = $('.menu-versao').dataset.cache;
  const botoes = [...document.querySelectorAll('[data-atualizar]')];
  const site = location.protocol.startsWith('http');
  let ultima = 0, ocupado = false, nova = null;

  function mostrar(texto, situacao) {
    $('#menu-atualizacao').textContent = texto;
    for (const b of botoes) {
      b.disabled = situacao === 'ocupado';
      b.classList.toggle('pede', situacao === 'nova');
      b.title = situacao === 'nova' ? texto : 'Atualizar o Lumen';
      b.querySelector('span').textContent = situacao === 'nova' ? 'Nova versão' : 'Atualizar';
    }
  }

  async function publicada() {
    // o número no fim evita qualquer cópia guardada; o service worker não responde por este arquivo
    const r = await fetch(`sw.js?agora=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const v = r.ok ? versaoDoCache(await r.text()) : null;
    if (!v) throw new Error('versão não encontrada');
    return v;
  }

  // devolve true (há versão nova), false (em dia) ou null (não deu para saber)
  async function conferir() {
    try {
      const v = await publicada();
      ultima = Date.now();
      nova = v === atual ? null : v;
    } catch { return null; }
    if (!nova) mostrar('Você está na versão mais nova.', 'em-dia');
    else mostrar(versaoCurta(nova) === versaoCurta(atual) ? 'Há correções novas para baixar.' : `A versão ${versaoCurta(nova)} já saiu.`, 'nova');
    return !!nova;
  }

  async function atualizar() {
    if (ocupado) return;
    if (!site) { D.avisar('Você está usando a cópia sem internet. Conecte-se, feche e abra o Lumen de novo.'); return; }
    ocupado = true;
    mostrar('Procurando versão nova…', 'ocupado');
    const ha = await conferir();
    if (!ha) {
      if (ha === null) mostrar('Não deu para procurar agora. Confira a internet e tente de novo.', nova ? 'nova' : 'erro');
      D.avisar($('#menu-atualizacao').textContent);
      ocupado = false;
      return;
    }
    mostrar('Atualizando… suas fichas e mesas continuam aqui.', 'ocupado');
    D.avisar('Atualizando…');
    try {
      await trocarServiceWorker().catch((e) => console.warn('Service worker não atualizado', e));
      if (!salvarJa()) throw new Error('sem espaço para salvar'); // antes de sair da mesa, para nada mudar se não couber
      const mesa = await D.antesDeRecarregar();
      salvarJa();
      sessionStorage.setItem(CHAVE_FEITO, atual);
      if (mesa) location.replace(`${location.pathname}?mesa=${mesa}`); // volta direto para a mesma mesa
      else location.reload();
    } catch (e) {
      console.warn('Atualização interrompida', e);
      ocupado = false;
      mostrar('Não atualizei: o aparelho está sem espaço para salvar.', 'nova');
      D.avisar($('#menu-atualizacao').textContent);
    }
  }

  botoes.forEach((b) => b.addEventListener('click', atualizar));
  if (!site) { mostrar('Cópia sem internet.', 'erro'); return; }

  const antes = sessionStorage.getItem(CHAVE_FEITO);
  sessionStorage.removeItem(CHAVE_FEITO);
  if (antes && antes !== atual) D.avisar(`Pronto! Lumen atualizado (versão ${versaoCurta(atual)}).`);

  const conferirSozinho = (intervalo) => { if (!ocupado && !document.hidden && Date.now() - ultima > intervalo) conferir(); };
  conferirSozinho(0);
  setInterval(() => conferirSozinho(30 * MINUTO), 5 * MINUTO);
  document.addEventListener('visibilitychange', () => conferirSozinho(10 * MINUTO));
  addEventListener('online', () => conferirSozinho(MINUTO));
}
