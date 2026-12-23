import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { versaoDoCache, versaoCurta } = await import('../js/atualizar.js');

test('lê a versão do sw.js publicado e mostra o número que a pessoa conhece', () => {
  assert.match(versaoDoCache(readFileSync(new URL('../sw.js', import.meta.url), 'utf8')), /^lumen-\d+\.\d+\.\d+(-\d+)?$/);
  assert.equal(versaoDoCache('<html>página de erro</html>'), null);
  assert.equal(versaoCurta('lumen-1.8.0-2'), '1.8');
  assert.equal(versaoCurta('lumen-0.9.3'), '0.9.3');
});
