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
const assets = ${JSON.stringify(files)}
self.addEventListener('install', event => {
  event.waitUntil(caches.open(name).then(cache => cache.addAll(assets)))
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
  event.respondWith((async () => {
    const cache = await caches.open(name)
    const key = request.mode === 'navigate' ? '/index.html' : request
    const response = await cache.match(key, { ignoreVary: true })
    return response || fetch(request)
  })())
})
`
writeFileSync('dist/sw.js', worker)
