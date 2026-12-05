// Service worker do CALL DO IGONES: deixa o app instalável e abre mais rápido.
// Só guarda arquivos do próprio site que nunca mudam (assets com hash, fontes,
// ícones). Páginas, login, mensagens e chamadas sempre vêm da rede.
const CACHE = "cdi-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const nome of await caches.keys()) if (nome !== CACHE) await caches.delete(nome);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!/\/(assets|icones)\//.test(url.pathname)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const salvo = await cache.match(req);
    if (salvo) return salvo;
    const resp = await fetch(req);
    if (resp.ok) cache.put(req, resp.clone());
    return resp;
  })());
});
