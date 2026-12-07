// Lumen para Windows: abre o site publicado (que se atualiza sozinho)
// e, se estiver sem internet, usa a cópia embutida no instalador.
const { app, BrowserWindow, protocol, net, shell, Menu } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const SITE = 'https://tikadegalinha.github.io/lumen/';
const LOCAL = 'app://lumen/index.html';
const PASTA_WEB = path.join(__dirname, '..', 'www');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

async function siteNoAr() {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    const r = await net.fetch(SITE, { method: 'HEAD', signal: ctrl.signal, cache: 'no-store' });
    clearTimeout(t);
    return r.ok;
  } catch { return false; }
}

async function criarJanela() {
  const janela = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600,
    backgroundColor: '#14161b', title: 'Lumen',
    icon: path.join(__dirname, '..', 'icones', 'icone-512.png'),
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  // Links externos abrem no navegador.
  janela.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  janela.webContents.on('did-fail-load', (_e, _cod, _desc, url, principal) => {
    if (principal && url.startsWith(SITE)) janela.loadURL(LOCAL);
  });
  janela.loadURL((await siteNoAr()) ? SITE : LOCAL);
}

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const caminho = decodeURIComponent(new URL(req.url).pathname);
    const arquivo = path.normalize(path.join(PASTA_WEB, caminho));
    if (!arquivo.startsWith(PASTA_WEB)) return new Response('Proibido', { status: 403 });
    return net.fetch(pathToFileURL(arquivo).toString());
  });
  Menu.setApplicationMenu(null);
  criarJanela();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) criarJanela(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
