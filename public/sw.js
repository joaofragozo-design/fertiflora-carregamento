// v4: ícones novos (folha verde sobre oliva) — versão nova descarta o cache
// antigo que ainda servia os ícones da identidade anterior
const CACHE = 'fertiflora-v5' // v5: app mudou para fertiflora.vercel.app/logistica (portal)
// Prefixo do app no portal ("/logistica"), tirado do escopo do próprio service worker.
const BASE = new URL(self.registration.scope).pathname.replace(/\/$/, '')

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  )
  self.clients.claim()
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)

  // Só cacheia assets estáticos do Next.js — nunca HTML/navegação
  const isStaticAsset =
    url.origin === self.location.origin && (
      url.pathname.startsWith(BASE + '/_next/static/') ||
      url.pathname.startsWith(BASE + '/icons/') ||
      url.pathname === BASE + '/fertiflora-mark-verde.png'
    )

  if (!isStaticAsset) return // deixa o browser lidar normalmente

  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached
      return fetch(e.request).then((res) => {
        const clone = res.clone()
        caches.open(CACHE).then((c) => c.put(e.request, clone))
        return res
      })
    })
  )
})
