import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter(
    (x) =>
      x.isFile() &&
      x.name !== 'sw.js' &&
      x.name !== '_redirects' &&
      x.name !== '_headers',
  )
  .map((x) => x.parentPath.replace(/^dist/, '') + '/' + x.name)
const id =
  'lab-' +
  createHash('sha256')
    .update(
      files
        .map((f) =>
          createHash('sha256')
            .update(readFileSync('dist' + f))
            .digest('hex'),
        )
        .join(),
    )
    .digest('hex')
    .slice(0, 12)
const worker = `
const name = ${JSON.stringify(id)}
const assets = ${JSON.stringify(files.map((f) => (f === '/index.html' ? '/' : f)))}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(name)
    await cache.addAll(assets.map(path => new Request(path, { cache: 'reload' })))
    await self.skipWaiting()
  })())
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('lab-') && key !== name) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      let online
      try {
        online = await fetch(request, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
        if (online.status < 500) return online
      } catch { /* Offline or no response within the navigation budget. */ }
      const cache = await caches.open(name)
      const shell = await cache.match('/', { ignoreVary: true })
      if (shell) return new Response(shell.body, { status: 200, headers: shell.headers })
      return online || Response.error()
    })())
    return
  }
  event.respondWith((async () => {
    try {
      const cache = await caches.open(name)
      if(request.cache==='reload' && new URL(request.url).pathname.startsWith('/bank/') && new URL(request.url).pathname.endsWith('.json')){
        const fresh=await fetch(request)
        if(fresh.ok && Array.isArray(await fresh.clone().json()))await cache.put(request,fresh.clone())
        return fresh
      }
      const response = await cache.match(request, { ignoreVary: true })
      if (response) return response
    } catch { /* Storage can be temporarily unavailable. */ }
    return fetch(request)
  })())
})
`
writeFileSync('dist/sw.js', worker)
