// A página de apresentação precisa bater com o que o Lumen realmente tem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

const raiz = new URL('../', import.meta.url);
const html = readFileSync(new URL('apresentacao/index.html', raiz), 'utf8');
const css = readFileSync(new URL('apresentacao/apresentacao.css', raiz), 'utf8');
const json = (c) => JSON.parse(readFileSync(new URL(c, raiz), 'utf8'));

test('os sistemas citados são os pacotes que existem (fora o exemplo)', () => {
  const citados = [...html.matchAll(/data-sistema="([^"]+)"/g)].map(m => m[1]).sort();
  const pacotes = readdirSync(new URL('packs/', raiz)).filter(f => f.endsWith('.json')).map(f => json('packs/' + f).id).filter(id => id !== 'exemplo-d20').sort();
  assert.deepEqual(citados, pacotes);
});

test('os números citados batem com os pacotes e com a biblioteca', () => {
  for (const [, chave, n] of html.matchAll(/data-conta="([^"]+)">(\d+)</g)) {
    const [id, secao] = chave.split('.');
    const real = id === 'mapas' ? json('biblioteca/mapas.json').length : json(`packs/${id}.json`).compendio[secao].length;
    assert.equal(Number(n), real, chave);
  }
});

test('imagens, fontes e links locais existem', () => {
  const base = new URL('apresentacao/', raiz);
  const refs = [...html.matchAll(/(?:src|href|poster)="([^"#]+)"/g), ...css.matchAll(/url\(([^)]+)\)/g)].map(m => m[1].split('?')[0]).filter(r => !r.startsWith('http'));
  for (const r of refs) assert.ok(existsSync(new URL(r, base)), r);
});

test('a imagem da prévia do link existe, no app e na apresentação', () => {
  for (const pagina of [html, readFileSync(new URL('index.html', raiz), 'utf8')]) {
    const url = pagina.match(/og:image" content="https:\/\/tikadegalinha\.github\.io\/lumen\/([^"]+)"/)?.[1];
    assert.ok(url && existsSync(new URL(url, raiz)), url);
  }
});

test('os botões de baixar apontam para os arquivos que o workflow publica', () => {
  const publicar = readFileSync(new URL('.github/workflows/apps.yml', raiz), 'utf8').match(/gh release create (.+)/)[1];
  const arquivos = [...html.matchAll(/releases\/download\/([^/"]+)\/([^"]+)"/g)];
  assert.equal(arquivos.length, 2);
  for (const [, tag, nome] of arquivos) assert.ok(publicar.split(' ').includes(tag) && publicar.split(' ').includes(nome), nome);
});
