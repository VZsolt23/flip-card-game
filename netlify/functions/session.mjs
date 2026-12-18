import { getStore } from '@netlify/blobs'
import { randomBytes } from 'node:crypto'

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const MAX_BODY = 100_000

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

const newCode = () => Array.from(randomBytes(5), (b) => ALPHABET[b % ALPHABET.length]).join('')

// Csak a várt mezőket engedjük át.
function clean(body) {
  if (!body || !Array.isArray(body.players) || !Array.isArray(body.rounds)) return null
  const players = body.players.slice(0, 30).map((p) => ({
    id: String(p.id).slice(0, 20),
    name: String(p.name).slice(0, 40),
    color: String(p.color).slice(0, 20),
  }))
  const rounds = body.rounds.slice(0, 500).map((r) => {
    const o = {}
    players.forEach((p) => (o[p.id] = Number.isFinite(+r?.[p.id]) ? Math.trunc(+r[p.id]) : 0))
    return o
  })
  return { players, rounds, started: !!body.started }
}

export default async (req) => {
  const store = getStore('flip-sessions')
  const url = new URL(req.url)
  const parts = url.pathname.split('/').filter(Boolean)
  const i = parts.lastIndexOf('session')
  const code = (parts[i + 1] || '').toUpperCase()

  async function readBody() {
    const text = await req.text()
    if (text.length > MAX_BODY) return null
    try {
      return clean(JSON.parse(text))
    } catch {
      return null
    }
  }

  if (req.method === 'POST' && !code) {
    const state = await readBody()
    if (!state) return json({ error: 'bad_request' }, 400)
    let c = newCode()
    for (let n = 0; n < 5 && (await store.get(c)); n++) c = newCode()
    const hostKey = randomBytes(16).toString('hex')
    await store.setJSON(c, { hostKey, state, version: 1, updatedAt: Date.now() })
    return json({ code: c, hostKey })
  }

  if (!code) return json({ error: 'bad_request' }, 400)
  const rec = await store.get(code, { type: 'json' })
  if (!rec) return json({ error: 'not_found' }, 404)

  if (req.method === 'GET') {
    if (url.searchParams.get('v') === String(rec.version)) return json({ unchanged: true })
    return json({ state: rec.state, version: rec.version })
  }

  if (req.method === 'PUT') {
    if (req.headers.get('x-host-key') !== rec.hostKey) return json({ error: 'forbidden' }, 403)
    const state = await readBody()
    if (!state) return json({ error: 'bad_request' }, 400)
    await store.setJSON(code, { ...rec, state, version: rec.version + 1, updatedAt: Date.now() })
    return json({ ok: true })
  }

  return json({ error: 'method_not_allowed' }, 405)
}
