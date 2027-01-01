// Visit counts for the site. POST /api/visits records a page view and GET returns the totals.
// No cookies, addresses or browser details are stored. A visitor is a hash that changes every day.
// Locations are rounded to 1 degree.

const schema = [
  'CREATE TABLE IF NOT EXISTS daily (date TEXT PRIMARY KEY, views INTEGER NOT NULL, visitors INTEGER NOT NULL) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS counts (kind TEXT, name TEXT, views INTEGER NOT NULL, visitors INTEGER NOT NULL, PRIMARY KEY (kind, name)) WITHOUT ROWID',
  // Both hold the current day only.
  'CREATE TABLE IF NOT EXISTS seen (date TEXT, kind TEXT, name TEXT, visitor TEXT, PRIMARY KEY (date, kind, name, visitor)) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS salts (date TEXT PRIMARY KEY, salt TEXT NOT NULL) WITHOUT ROWID',
]
const robots = /bot\b|crawl|spider|slurp|preview|headless|lighthouse|python|curl|wget|java\/|go-http|node|axios|monitor|facebookexternalhit/i
const pages = /^(?:overview|metrics|tasks|compare|method|matrix|tasks\/[a-z0-9_-]{1,40}|models(?:\/[a-z0-9._-]{1,40})?)$/
const hosts = /^(?=.{1,80}$)[a-z0-9-]+(?:\.[a-z0-9-]+)+$/

const reply = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
})

// The tables are created on first use.
async function withTables(db, action) {
  try {
    return await action()
  } catch (error) {
    if (!String(error).includes('no such table')) throw error
    await db.batch(schema.map(sql => db.prepare(sql)))
    return action()
  }
}

async function dailySalt(db, date) {
  const stored = await db.prepare('SELECT salt FROM salts WHERE date = ?').bind(date).first('salt')
  if (stored) return stored
  const [, , , row] = await db.batch([
    db.prepare('DELETE FROM salts WHERE date < ?').bind(date),
    db.prepare('DELETE FROM seen WHERE date < ?').bind(date),
    db.prepare('INSERT OR IGNORE INTO salts VALUES (?, ?)').bind(date, crypto.randomUUID()),
    db.prepare('SELECT salt FROM salts WHERE date = ?').bind(date),
  ])
  return row.results[0].salt
}

// Cloudflare estimates the coordinates from the address. They are missing for some visits.
function placeOf({ country, latitude, longitude } = {}) {
  const [lat, lng] = [latitude, longitude].map(value => Math.round(parseFloat(value)))
  if (/^[A-Z]{2}$/.test(country) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return `${country},${lat},${lng}`
}

// The first view of a visit says where it came from. Later ones leave this out.
function sourceOf(visit, site) {
  if (visit.source === undefined) return
  const campaign = String(visit.campaign ?? '').trim().toLowerCase()
  if (/^[a-z0-9_.-]{1,40}$/.test(campaign)) return 'utm:' + campaign
  const host = String(visit.source).toLowerCase().replace(/^www\./, '')
  if (host === site) return
  return hosts.test(host) ? host : 'direct'
}

async function record(request, env, site) {
  const agent = request.headers.get('user-agent') ?? ''
  if (new URL(request.url).hostname !== site || !agent || robots.test(agent)) return
  if (request.headers.get('dnt') === '1' || request.headers.get('sec-gpc') === '1') return
  if (request.headers.get('origin') !== 'https://' + site) return
  const text = await request.text()
  if (text.length > 500) return
  let visit
  try {
    visit = JSON.parse(text)
  } catch {
    return
  }
  if (typeof visit?.page !== 'string' || !pages.test(visit.page)) return

  const db = env.DB
  const date = new Date().toISOString().slice(0, 10)
  const salt = await dailySalt(db, date)
  const address = request.headers.get('cf-connecting-ip') ?? ''
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode([salt, address, agent].join('\n')))
  const visitor = [...new Uint8Array(hash).slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('')

  const source = sourceOf(visit, site)
  const place = placeOf(request.cf)
  const names = [['page', visit.page], ['region', request.cf?.country ?? 'XX'], ...(source ? [['source', source]] : []), ...(place ? [['place', place]] : [])]
  const fresh = 'NOT EXISTS (SELECT 1 FROM seen WHERE date = ?1 AND kind = ?2 AND name = ?3 AND visitor = ?4)'
  const add = 'DO UPDATE SET views = views + 1, visitors = visitors + excluded.visitors'
  const see = db.prepare('INSERT OR IGNORE INTO seen VALUES (?, ?, ?, ?)')
  await db.batch([
    db.prepare(`INSERT INTO daily SELECT ?1, 1, ${fresh} WHERE true ON CONFLICT (date) ${add}`).bind(date, 'day', '', visitor),
    see.bind(date, 'day', '', visitor),
    ...names.flatMap(([kind, name]) => [
      db.prepare(`INSERT INTO counts SELECT ?2, ?3, 1, ${fresh} WHERE true ON CONFLICT (kind, name) ${add}`).bind(date, kind, name, visitor),
      see.bind(date, kind, name, visitor),
    ]),
  ])
}

async function summary(db) {
  const [days, counts, places] = await db.batch([
    db.prepare('SELECT date, views, visitors FROM daily ORDER BY date'),
    db.prepare("SELECT kind, name, views, visitors FROM counts WHERE kind IN ('page', 'source', 'region') ORDER BY visitors DESC, views DESC, name LIMIT 1000"),
    db.prepare("SELECT name, views, visitors FROM counts WHERE kind = 'place' ORDER BY visitors DESC, views DESC, name LIMIT 1000"),
  ])
  const list = kind => counts.results.filter(row => row.kind === kind).map(({ name, views, visitors }) => ({ name, views, visitors }))
  return { updatedAt: new Date().toISOString(), days: days.results, pages: list('page'), sources: list('source'), regions: list('region'), places: places.results }
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url)
    if (url.pathname !== '/api/visits') return new Response('Not found', { status: 404 })
    try {
      if (request.method === 'POST') {
        await withTables(env.DB, () => record(request.clone(), env, env.SITE_HOST))
        return reply(204)
      }
      if (request.method !== 'GET') return reply(405, { error: 'method not allowed' })
      const key = new Request(url.origin + url.pathname)
      const cached = await caches.default.match(key)
      if (cached) return cached
      const response = reply(200, await withTables(env.DB, () => summary(env.DB)))
      response.headers.set('cache-control', 'public, max-age=60')
      context.waitUntil(caches.default.put(key, response.clone()))
      return response
    } catch (error) {
      console.error(error)
      return reply(503, { error: 'visit counts are unavailable' })
    }
  },
}
