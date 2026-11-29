// Letterwise outgoing-data guard.
//
// A service worker sits between the page and the network. Every request that carries a body is
// read here before it leaves. If it contains a detail the reader chose to hide, it is refused.
// The page has its own check (assist.ts); this one is independent of it, so a bug in the page
// cannot send a hidden detail on its own.
//
// The hidden details are kept in memory only, never stored, and only for as long as the browser
// keeps this worker alive. The page arms the guard again before every online request. A request to
// an AI endpoint that arrives while the guard is not armed is refused: it fails closed.
import { AI_HOSTS, countPlaceholders, findLeaks } from './guard-core.js'

/** @type {string[] | null} */
let hidden = null

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('message', (event) => {
  const data = event.data ?? {}
  if (data.type === 'arm') {
    hidden = Array.isArray(data.hidden) ? data.hidden.filter((v) => typeof v === 'string') : []
    event.ports[0]?.postMessage({ armed: true, hidden: hidden.length })
  } else if (data.type === 'ping') {
    event.ports[0]?.postMessage({ armed: hidden !== null })
  }
})

async function report(clientId, message) {
  const client = clientId ? await self.clients.get(clientId) : null
  const targets = client ? [client] : await self.clients.matchAll({ type: 'window' })
  for (const c of targets) c.postMessage({ source: 'letterwise-guard', ...message })
}

const refuse = (reason) =>
  new Response(JSON.stringify({ error: { code: 403, status: 'BLOCKED_BY_LETTERWISE_GUARD', message: reason } }), {
    status: 403,
    headers: { 'Content-Type': 'application/json' },
  })

async function sha256(text) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function inspect(event) {
  const { request } = event
  const url = new URL(request.url)
  const toAi = AI_HOSTS.includes(url.hostname)
  let body = ''
  try {
    body = await request.clone().text()
  } catch {
    if (toAi) return refuse('The request could not be read, so it was not sent.')
    return fetch(request)
  }
  if (hidden === null) {
    if (!toAi) return fetch(request)
    await report(event.clientId, { type: 'blocked', host: url.hostname, at: Date.now(), found: 0, reason: 'not-armed' })
    return refuse('The guard had no list of hidden details for this request, so it was not sent.')
  }
  const found = findLeaks(body, request.url, hidden)
  if (found.length) {
    // Only the number of details is reported, never the details themselves.
    await report(event.clientId, { type: 'blocked', host: url.hostname, at: Date.now(), found: found.length, reason: 'hidden-detail' })
    return refuse(`${found.length} hidden detail${found.length === 1 ? ' was' : 's were'} in this request, so it was not sent.`)
  }
  if (toAi) {
    await report(event.clientId, {
      type: 'passed',
      host: url.hostname,
      at: Date.now(),
      bytes: new TextEncoder().encode(body).length,
      checked: hidden.length,
      placeholders: countPlaceholders(body),
      sha256: await sha256(body),
    })
  }
  return fetch(request)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  // Requests without a body (page loads, scripts, fonts) carry no letter text.
  if (request.method === 'GET' || request.method === 'HEAD') return
  event.respondWith(inspect(event))
})
