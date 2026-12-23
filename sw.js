// Lumen: funciona sem internet depois da primeira visita.
// Troque VERSAO a cada publicação para os aparelhos baixarem os arquivos novos.
// Mudança grande troca o número (também em package.json e no menu); correção pequena só acrescenta -2, -3...
// Copie o valor inteiro para data-cache em index.html: é assim que o botão Atualizar sabe qual versão está aberta.
const VERSAO = 'lumen-1.8.0';
const ARQUIVOS = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/app.js', 'js/dice.js', 'js/pack.js', 'js/mesa.js', 'js/grade.js', 'js/store.js',
  'js/visao.js', 'js/uvtt.js', 'js/imagens.js', 'js/biblioteca.js', 'js/mapaui.js', 'js/mestre.js', 'js/nuvem.js', 'js/sincronia.js', 'js/onlineui.js', 'js/menu.js', 'js/atualizar.js', 'js/firebase-config.js',
  'packs/exemplo-d20.json', 'packs/dnd5e-srd.json', 'packs/fate-core.json', 'packs/cairn.json', 'packs/ironsworn.json', 'packs/forged-dark.json', 'packs/orc-3acoes.json', 'packs/d100-orc.json', 'packs/fabula-ultima.json', 'icones/icone-192.png', 'icones/icone-512.png', 'icones/apple-touch-icon.png',
  'js/comeco.js', 'js/demo.js', 'js/som.js', 'js/vez.js', 'js/dados3d.js', 'sons/sons.json',
  'js/comunidade.js', 'js/galeria-regras.js', 'js/atalhos.js', 'js/nivel.js', 'js/nivel-regras.js', 'js/fichapdf.js', 'js/pdf.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS.map(a => new Request(a, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Rede primeiro (para pegar atualizações), cache quando estiver sem internet.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (e.request.headers.has('range') || e.request.destination === 'video') return; // vídeo vem em pedaços, que o cache não aceita
  if (new URL(e.request.url).pathname.endsWith('/sw.js')) return; // o botão Atualizar precisa da versão publicada, nunca da guardada
  e.respondWith(
    // no-cache: pergunta ao site se o arquivo mudou. Sem isso, o navegador repete a cópia antiga por até 10 minutos.
    fetch(e.request, { cache: 'no-cache' })
      .then(r => { const copia = r.clone(); caches.open(VERSAO).then(c => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
