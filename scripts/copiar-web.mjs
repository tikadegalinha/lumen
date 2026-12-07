// Copia os arquivos do site para www/, que vira o conteúdo embutido no .exe e no .apk.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
const ITENS = ['index.html', 'offline.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'packs', 'icones'];
rmSync('www', { recursive: true, force: true });
mkdirSync('www');
for (const i of ITENS) cpSync(i, `www/${i}`, { recursive: true });
console.log('www/ pronto');
