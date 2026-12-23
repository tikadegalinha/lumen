// Confere, publica e retira sistemas da galeria. Roda no GitHub Actions (.github/workflows/galeria.yml).
// Uso: node scripts/galeria.mjs conferir | publicar | retirar | avisar-publicar | avisar-retirar
import { readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { conferirParaGaleria, MAX_BYTES } from '../js/galeria-regras.js';

const RAIZ = new URL('../', import.meta.url);
const MARCA = '<!-- lumen-galeria';
const RE_ANEXO = /https:\/\/github\.com\/user-attachments\/files\/\d+\/[A-Za-z0-9._%-]+\.json(?![A-Za-z0-9._%-])/g;

export const anexos = (corpo) => [...new Set(String(corpo || '').match(RE_ANEXO) || [])];

// Texto de outra pessoa dentro de um comentário: vira código, sem links, menções nem formatação.
export const citar = (s, max = 200) => '`' + (String(s ?? '').replace(/[`\s]+/g, ' ').trim().slice(0, max) || ' ') + '`';

async function baixar(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Não consegui baixar o arquivo (${r.status})`);
  const partes = []; let total = 0;
  for await (const parte of r.body) {
    total += parte.length;
    if (total > MAX_BYTES) throw new Error(`O arquivo passa de ${MAX_BYTES / 1024} KB`);
    partes.push(parte);
  }
  return Buffer.concat(partes);
}

// Lê o anexo da issue e confere. Devolve { erros, avisos, links, resumo, pacote, sha }.
export async function analisar(issue, { galeria, embutidos }) {
  const falha = (m) => ({ ok: false, erros: [m], avisos: [], links: [] });
  const urls = anexos(issue.body);
  if (urls.length !== 1) return falha(urls.length ? 'Deixe só um arquivo no envio' : 'Não achei o arquivo .json do sistema no envio');
  let bytes, pacote;
  try { bytes = await baixar(urls[0]); } catch (e) { return falha(e.message); }
  const sha = createHash('sha256').update(bytes).digest('hex');
  try { pacote = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')); } catch { return { ...falha('O arquivo não é um JSON válido'), sha }; }
  const r = { ...conferirParaGaleria(pacote, { embutidos }), pacote, sha };
  const atual = r.ok && galeria.find(g => g.id === pacote.id);
  if (atual) {
    if (atual.conta !== issue.user.id) { r.ok = false; r.erros.push(`O id "${pacote.id}" já é de um sistema enviado por outra conta. Troque o id`); }
    else if (atual.versao === r.resumo.versao) { r.ok = false; r.erros.push('Esta versão já está na galeria. Aumente o número em "versao"'); }
    else r.atualiza = atual.versao;
  }
  return r;
}

export function relatorio(r) {
  const lista = (l) => l.slice(0, 20).map(x => `- ${citar(x, 300)}`).join('\n') + (l.length > 20 ? `\n- e mais ${l.length - 20}` : '');
  const marca = `${MARCA} sha=${r.ok ? r.sha : 'nenhum'} -->`;
  if (!r.ok) return `${marca}\n**O arquivo ainda não pode entrar na galeria.** Falta acertar:\n\n${lista(r.erros)}\n\nCorrija o arquivo e edite o envio com o novo anexo. A conferência roda de novo sozinha.`;
  const s = r.resumo;
  return `${marca}\n**Arquivo conferido, sem defeitos.** Agora é só esperar a aprovação.\n
| | |\n|---|---|\n${[['Nome', s.nome], ['Versão', r.atualiza ? `${s.versao} (na galeria: ${r.atualiza})` : s.versao], ['Autor', s.autor], ['Licença', s.licenca], ['Descrição', s.descricao], ['Verbetes no manual', s.manual]].map(([k, v]) => `| ${k} | ${citar(v, 800).replaceAll('|', '/')} |`).join('\n')}
${r.avisos.length ? `\nAvisos:\n\n${lista(r.avisos)}\n` : ''}${r.links.length ? `\nLinks dentro do arquivo:\n\n${lista(r.links)}\n` : ''}
<details><summary>Para quem aprova</summary>\n\nConfira se a licença combina com a origem declarada acima e se os textos não vêm de um livro comercial. Para aprovar, ponha a etiqueta \`publicar\`. Para tirar da galeria depois, use \`retirar\`.\n</details>`;
}

// ---------- pasta galeria/ ----------
const INDICE = new URL('galeria/galeria.json', RAIZ);
const arquivo = (id) => new URL(`galeria/pacotes/${id}.json`, RAIZ);
const lerGaleria = () => JSON.parse(readFileSync(INDICE, 'utf8'));
const gravarGaleria = (l) => writeFileSync(INDICE, JSON.stringify(l.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), null, 1) + '\n');
const lerEmbutidos = () => readdirSync(new URL('packs/', RAIZ)).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(`packs/${f}`, RAIZ), 'utf8')).id);

// ---------- GitHub ----------
async function api(caminho, metodo = 'GET', corpo) {
  const r = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${caminho}`, {
    method: metodo, body: corpo && JSON.stringify(corpo),
    headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json', 'content-type': 'application/json' },
  });
  if (!r.ok) throw new Error(`GitHub ${metodo} ${caminho}: ${r.status}`);
  return r.status === 204 ? null : r.json();
}
// a conferência é sempre a mesma resposta, atualizada; só vale a que o próprio robô escreveu
async function acharConferencia(n) {
  for (let pagina = 1; ; pagina++) {
    const l = await api(`issues/${n}/comments?per_page=100&page=${pagina}`);
    const c = l.find(x => x.user?.login === 'github-actions[bot]' && x.body.startsWith(MARCA));
    if (c || l.length < 100) return c;
  }
}
async function responder(n, texto) {
  const c = await acharConferencia(n);
  await (c ? api(`issues/comments/${c.id}`, 'PATCH', { body: texto }) : api(`issues/${n}/comments`, 'POST', { body: texto }));
}

export async function executar(acao, evento) {
  const n = evento.issue.number;
  // o envio pode ter sido editado depois do evento: vale o texto de agora
  const issue = await api(`issues/${n}`);
  const contexto = { galeria: lerGaleria(), embutidos: lerEmbutidos() };

  if (acao === 'conferir') { await responder(n, relatorio(await analisar(issue, contexto))); return true; }

  if (acao === 'publicar') {
    const r = await analisar(issue, contexto);
    const visto = (await acharConferencia(n))?.body.match(/ sha=([0-9a-f]{64}) /)?.[1];
    if (!r.ok || visto !== r.sha) {
      await responder(n, relatorio(r) + (r.ok ? '\n\n**Não publiquei:** o arquivo mudou depois da última conferência. Olhe de novo e, se estiver certo, tire e ponha a etiqueta `publicar`.' : ''));
      return false;
    }
    writeFileSync(arquivo(r.pacote.id), JSON.stringify(r.pacote, null, 1) + '\n');
    gravarGaleria([...contexto.galeria.filter(g => g.id !== r.pacote.id), { ...r.resumo, envio: n, conta: issue.user.id }]);
    return true;
  }

  if (acao === 'retirar') {
    for (const g of contexto.galeria.filter(x => x.envio === n)) rmSync(arquivo(g.id), { force: true });
    gravarGaleria(contexto.galeria.filter(x => x.envio !== n));
    return true;
  }

  const textos = {
    'avisar-publicar': 'Aprovado! O sistema aparece na galeria do Lumen em alguns minutos: menu principal, **Galeria de sistemas**. Obrigado por compartilhar.',
    'avisar-retirar': 'Este sistema saiu da galeria do Lumen. Quem já instalou continua com a cópia no aparelho.',
  };
  if (!textos[acao]) throw new Error(`Ação desconhecida: ${acao}`);
  await api(`issues/${n}/comments`, 'POST', { body: textos[acao] });
  await api(`issues/${n}`, 'PATCH', { state: 'closed', state_reason: acao === 'avisar-publicar' ? 'completed' : 'not_planned' });
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const evento = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  if (!(await executar(process.argv[2], evento))) process.exitCode = 1;
}
