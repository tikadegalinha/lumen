// Galeria de sistemas: o que entra, o que é recusado e o caminho do envio até a pasta galeria/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, cpSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { conferirParaGaleria, MAX_BYTES } from '../js/galeria-regras.js';
import { rolar } from '../js/dice.js';
import { anexos, citar } from '../scripts/galeria.mjs';

const raiz = new URL('../', import.meta.url);
const json = (f) => JSON.parse(readFileSync(new URL(f, raiz), 'utf8'));
const meu = (muda = {}) => ({ ...json('packs/exemplo-d20.json'), id: 'meu-sistema', autor: 'Ana', ...muda });
const erros = (p, o) => conferirParaGaleria(p, o).erros.join('\n');

test('a galeria publicada está em ordem', () => {
  const indice = json('galeria/galeria.json');
  const arquivos = readdirSync(new URL('galeria/pacotes/', raiz)).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort();
  assert.deepEqual(indice.map(g => g.id).sort(), arquivos);
  for (const g of indice) {
    const p = json(`galeria/pacotes/${g.id}.json`);
    assert.equal(p.id, g.id);
    assert.equal(p.versao, g.versao);
    assert.equal(erros(p), '', g.id);
  }
});

test('os sistemas que vêm com o Lumen passariam na conferência de conteúdo', () => {
  for (const f of readdirSync(new URL('packs/', raiz))) {
    if (f !== 'dnd5e-srd.json') assert.equal(erros(json(`packs/${f}`)), '', f);
  }
  assert.match(erros(meu({ id: 'cairn' }), { embutidos: ['cairn'] }), /já é de um sistema/);
});

test('recusa o que quebraria ou enganaria quem instala', () => {
  assert.equal(erros(meu()), '');
  for (const x of [null, [], 'x', 3, {}, { id: 'a' }]) assert.equal(conferirParaGaleria(x).ok, false);
  assert.match(erros(meu({ id: '../fora' })), /"id"/);
  assert.match(erros(meu({ autor: '' })), /autor/);
  assert.match(erros(meu({ licenca: undefined })), /licenca/);
  assert.match(erros(meu({ link_licenca: 'javascript:alert(1)' })), /link_licenca/);
  assert.match(erros(meu({ _galeria: true })), /reservados/);
  assert.match(erros(meu({ compendio: { itens: [null] } })), /precisa ser um objeto/);
  assert.match(erros(meu({ compendio: { itens: [{ nome: 'x', aplicar: { a: null } }] } })), /aplicar/);
  assert.match(erros(meu({ compendio: { itens: [{ nome: 'x', texto: 'data:image/png;base64,AAAA' }] } })), /imagens/);
  assert.match(erros(JSON.parse('{"__proto__": {"a": 1}}')), /__proto__/);
  const p = meu();
  p.ficha.atributos[0].max = '"><img src=x onerror=alert(1)>';
  assert.match(erros(p), /precisa ser um número/);
  const q = meu();
  q.ficha.rolagens = [{ nome: 'Trava', formula: '1d999999999' }];
  assert.match(erros(q), /faces demais/);
  assert.throws(() => rolar('1d{x}', { x: 1e9 }), /faces demais/);
});

test('links do arquivo aparecem para quem aprova', () => {
  assert.deepEqual(conferirParaGaleria(meu({ descricao: 'Veja https://exemplo.com/a.' })).links, ['https://exemplo.com/a.']);
});

test('anexos e textos de fora', () => {
  assert.deepEqual(anexos('[a.json](https://github.com/user-attachments/files/12/a.json)'), ['https://github.com/user-attachments/files/12/a.json']);
  assert.deepEqual(anexos('https://ruim.com/a.json https://github.com/user-attachments/files/12/a.json.exe https://github.com/user-attachments/files/../x.json'), []);
  assert.equal(citar('oi `@fulano`\n# título'), '`oi @fulano # título`');
});

test('do envio à galeria: confere, publica, atualiza e retira', async () => {
  // cópia do projeto, para não mexer na galeria de verdade
  const pasta = mkdtempSync(join(tmpdir(), 'lumen-'));
  for (const d of ['js', 'packs', 'scripts', 'package.json']) cpSync(fileURLToPath(new URL(d, raiz)), join(pasta, d), { recursive: true });
  mkdirSync(join(pasta, 'galeria/pacotes'), { recursive: true });
  writeFileSync(join(pasta, 'galeria/galeria.json'), '[]');
  const { executar } = await import(pathToFileURL(join(pasta, 'scripts/galeria.mjs')).href);
  const indice = () => JSON.parse(readFileSync(join(pasta, 'galeria/galeria.json'), 'utf8'));

  const anexo = (n) => `https://github.com/user-attachments/files/${n}/meu-sistema.json`;
  const arquivos = {}, issues = {}, comentarios = {};
  const enviar = (n, conta, pacote) => { arquivos[anexo(n)] = typeof pacote === 'string' ? pacote : JSON.stringify(pacote); issues[n] = { number: n, user: { id: conta }, body: `### Arquivo\n\n[x](${anexo(n)})`, state: 'open' }; comentarios[n] = [{ id: n * 100, user: { login: 'intruso' }, body: `<!-- lumen-galeria sha=${'0'.repeat(64)} -->` }]; };
  const antes = globalThis.fetch;
  process.env.GITHUB_REPOSITORY = 'dono/lumen';
  globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
    if (arquivos[url]) return new Response(arquivos[url]);
    const c = url.replace('https://api.github.com/repos/dono/lumen/issues/', ''), dado = body && JSON.parse(body);
    let m;
    if ((m = c.match(/^(\d+)$/))) return Response.json(method === 'PATCH' ? Object.assign(issues[m[1]], dado) : issues[m[1]]);
    if ((m = c.match(/^(\d+)\/comments/))) {
      if (method === 'POST') comentarios[m[1]].push({ id: m[1] * 100 + comentarios[m[1]].length, user: { login: 'github-actions[bot]' }, ...dado });
      return Response.json(comentarios[m[1]]);
    }
    if ((m = c.match(/^comments\/(\d+)$/))) return Response.json(Object.assign(Object.values(comentarios).flat().find(x => x.id === Number(m[1])), dado));
    throw new Error('pedido inesperado: ' + url);
  };
  const rodar = (acao, n) => executar(acao, { issue: { number: n } });
  const resposta = (n) => comentarios[n].at(-1).body;
  try {
    enviar(1, 7, meu());
    assert.equal(await rodar('publicar', 1), false, 'sem conferência do robô não publica');
    assert.deepEqual(indice(), []);
    await rodar('conferir', 1);
    assert.match(resposta(1), /sem defeitos/);
    assert.equal(comentarios[1].length, 2, 'a resposta é atualizada, não repetida');

    arquivos[anexo(1)] = JSON.stringify(meu({ descricao: 'Trocado depois' }));
    assert.equal(await rodar('publicar', 1), false);
    assert.match(resposta(1), /mudou depois/);
    assert.equal(await rodar('publicar', 1), true);
    assert.deepEqual(indice().map(g => [g.id, g.descricao, g.envio, g.conta]), [['meu-sistema', 'Trocado depois', 1, 7]]);
    await rodar('avisar-publicar', 1);
    assert.equal(issues[1].state, 'closed');

    enviar(2, 8, meu({ versao: '2.0.0' }));
    await rodar('conferir', 2);
    assert.match(resposta(2), /outra conta/);
    enviar(3, 7, meu());
    await rodar('conferir', 3);
    assert.match(resposta(3), /Aumente o número/);
    enviar(4, 7, meu({ versao: '2.0.0' }));
    await rodar('conferir', 4);
    assert.equal(await rodar('publicar', 4), true);
    assert.deepEqual(indice().map(g => g.versao), ['2.0.0']);

    enviar(5, 9, '{ruim');
    await rodar('conferir', 5);
    assert.match(resposta(5), /JSON válido/);
    enviar(6, 9, 'x'.repeat(MAX_BYTES + 1));
    await rodar('conferir', 6);
    assert.match(resposta(6), /passa de 400 KB/);

    await rodar('retirar', 4);
    assert.deepEqual(indice(), []);
    assert.equal(existsSync(join(pasta, 'galeria/pacotes/meu-sistema.json')), false);
  } finally { globalThis.fetch = antes; }
});
