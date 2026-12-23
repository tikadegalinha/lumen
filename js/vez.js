// Lumen: aviso de vez. Quando a vez no combate chega a quem está neste aparelho, toca um som, vibra e mostra na tela.
import { estado, ouvir } from './store.js';
import { NUVEM, aoMudarNuvem, souMestre } from './nuvem.js';
import { donosDoToken } from './sincronia.js';

// ---------- regras (sem tela, testadas em tests/vez.test.mjs) ----------
export function daVez(combate) {
  const part = combate?.ativo ? combate.parts?.[combate.vez] : null;
  return part ? { part, chave: `${combate.rodada}:${part.id}` } : null;
}
// O jogador é avisado na vez dos tokens dele; o mestre, na vez de quem não é de nenhum jogador.
export function vezMinha(part, { tokens, personagens, eu, mestre }) {
  const t = part?.tid && tokens.find(x => x.id === part.tid);
  if (!t) return false; // escondido, ou o token ainda não chegou
  const donos = donosDoToken(t, personagens, eu);
  return donos.includes(eu) || (mestre && !donos.length);
}

export const VIBRACAO = [250, 120, 250];
export const podeVibrar = () => typeof navigator.vibrate === 'function' && matchMedia('(pointer: coarse)').matches;
export const vibrar = () => { try { return navigator.vibrate(VIBRACAO); } catch { return false; } };

export const minhaVez = (part) => !!NUVEM.mesa && vezMinha(part, {
  tokens: estado.mesa.tokens, personagens: estado.personagens, eu: NUVEM.user?.uid, mestre: souMestre(),
});

export function iniciarVez(D) {
  // D: { avisar, som }  som: o que iniciarSom devolve (null se o catálogo não carregou)
  const titulo = document.title;
  let chave = '', falta = false; // falta: a vez mudou por outra pessoa e ainda não foi avisada
  function conferir(deFora) {
    const v = NUVEM.mesa ? daVez(estado.combate) : null;
    if ((v?.chave || '') !== chave) { chave = v?.chave || ''; falta = deFora && !!v; }
    const minha = !!v && minhaVez(v.part);
    // quem está em outra aba do navegador vê a vez no título
    document.title = minha && !souMestre() ? `● Sua vez · ${titulo}` : titulo;
    if (!falta || !minha) return;
    falta = false;
    const nome = estado.mesa.tokens.find(t => t.id === v.part.tid)?.nome || v.part.nome;
    D.avisar(souMestre() ? `Vez de ${nome}` : `É a sua vez: ${nome}!`);
    if (estado.som?.avisoSom !== false) D.som?.aviso();
    if (estado.som?.avisoVibra !== false && podeVibrar()) vibrar();
  }
  // "combate" vem da nuvem antes de a tela mudar; o que a própria pessoa faz não precisa de aviso
  aoMudarNuvem((ev) => { if (ev === 'combate') conferir(true); else if (ev === 'mesa') conferir(false); });
  ouvir((ev) => { if (['combate', 'mesa', 'personagens'].includes(ev.tipo)) conferir(false); });
}
