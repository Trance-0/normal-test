import pg from 'pg'
import { createHash } from 'node:crypto'
import { allIds, publishedStats } from '../lib/experiment.mjs'

const cap = Number(process.env.MAX_RECORDS || 15000)
if (!Number.isSafeInteger(cap) || cap < 1 || cap > 15000) throw Error('MAX_RECORDS must be 1..15000')
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL?.replace(/([?&]sslmode=)require(?=&|$)/, '$1verify-full'),
  max: 3,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
  allowExitOnIdle: true,
})
// The provider can suspend idle sockets. The pool drops those connections.
pool.on('error', err => console.warn('Idle database connection closed', err.code))
const hash = text => createHash('sha256').update(text).digest()
const schema = `
  CREATE SCHEMA IF NOT EXISTS normal_v1;
  CREATE TABLE IF NOT EXISTS normal_v1.records (
    seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    token bytea UNIQUE NOT NULL,
    payload bytea NOT NULL CHECK (octet_length(payload) <= 16384),
    created timestamptz NOT NULL DEFAULT clock_timestamp()
  );
  CREATE INDEX IF NOT EXISTS expiry ON normal_v1.records(created);
  CREATE TABLE IF NOT EXISTS normal_v1.voters (
    token bytea PRIMARY KEY, expires timestamptz NOT NULL DEFAULT now()+interval '30 days'
  );
  CREATE INDEX IF NOT EXISTS voter_expiry ON normal_v1.voters(expires);
  CREATE TABLE IF NOT EXISTS normal_v1.totals (
    topic text PRIMARY KEY, positive bigint NOT NULL, total bigint NOT NULL
  );`
let ready
export async function init() {
  if (!process.env.DATABASE_URL) throw Error('Database unavailable')
  if (!ready) {
    ready = transaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(7759001)')
      await client.query(schema)
    }).catch(err => { ready = undefined; throw err })
  }
  return ready
}

async function transaction(fn) {
  const client = await pool.connect()
  let broken = false
  try {
    await client.query('BEGIN')
    const value = await fn(client)
    await client.query('COMMIT')
    return value
  } catch (error) {
    try { await client.query('ROLLBACK') } catch { broken = true }
    throw error
  } finally { client.release(broken) }
}

// Sequence values may have gaps after deletes or retries. Trim by row position.
async function trimRecords(client) {
  await client.query(`DELETE FROM normal_v1.records
    WHERE seq <= (SELECT seq FROM normal_v1.records ORDER BY seq DESC LIMIT 1 OFFSET $1)`, [cap])
}

export async function cleanup() {
  await init()
  return transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(7759002)')
    await client.query("DELETE FROM normal_v1.records WHERE created <= now()-interval '30 days'")
    await trimRecords(client)
    await client.query('DELETE FROM normal_v1.voters WHERE expires <= now()')
  })
}

export async function readRecord(token) {
  await init()
  const {rows} = await pool.query("SELECT payload, created FROM normal_v1.records WHERE token=$1 AND created > now()-interval '30 days'", [hash(token)])
  return rows[0] && { payload:rows[0].payload.toString('base64'), created:rows[0].created }
}
export async function forget(token) {
  await init()
  await pool.query('DELETE FROM normal_v1.records WHERE token=$1', [hash(token)])
}

export function validVote(vote) {
  if (!vote || typeof vote !== 'object' || Object.keys(vote).length !== 2 ||
      typeof vote.browser !== 'string' || !/^[a-f0-9]{64}$/.test(vote.browser)) return false
  const { answers } = vote
  return !!answers && typeof answers === 'object' && Object.keys(answers).length === allIds.length &&
    allIds.every(id => Object.hasOwn(answers, id) && [null, 0, 1].includes(answers[id])) &&
    allIds.some(id => answers[id] !== null)
}

export async function saveRecord(token, payload) {
  await init()
  return transaction(async client => {
    // Serialize insert + trim, independent of voting. Expiry is enforced on reads too.
    await client.query('SELECT pg_advisory_xact_lock(7759002)')
    await client.query("DELETE FROM normal_v1.records WHERE created <= now()-interval '30 days'")
    const saved = await client.query(`INSERT INTO normal_v1.records(token,payload)
      VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING created,seq`, [hash(token), payload])
    if (!saved.rowCount) return { duplicate: true }
    const {seq, created} = saved.rows[0]
    if (Number(seq) > cap) await trimRecords(client)
    return {created}
  })
}

export async function submitVote(vote) {
  if (!validVote(vote)) throw TypeError('Invalid vote')
  await init()
  return transaction(async client => {
    // Opportunistic cleanup also covers previews without scheduled jobs.
    await client.query('DELETE FROM normal_v1.voters WHERE expires <= now()')
    // The marker and counters share a transaction, so a failed increment
    // never consumes the browser's vote.
    const once = await client.query(`INSERT INTO normal_v1.voters(token) VALUES ($1)
      ON CONFLICT (token) DO NOTHING`, [hash('v1:' + vote.browser)])
    if (!once.rowCount) return { counted:false }
    const entries = Object.entries(vote.answers).filter(([,bit]) => bit !== null)
    if (entries.length === allIds.length) entries.push(['joint', Number(entries.every(([,bit]) => bit === 1))])
    entries.push(['sample',1])
    await client.query(`INSERT INTO normal_v1.totals(topic,positive,total)
      SELECT key, value::int, 1 FROM jsonb_each_text($1::jsonb) ORDER BY key
      ON CONFLICT (topic) DO UPDATE SET positive=normal_v1.totals.positive + EXCLUDED.positive,
        total=normal_v1.totals.total + 1`, [JSON.stringify(Object.fromEntries(entries))])
    return {counted:true}
  })
}

export async function statistics() {
  await init()
  return publishedStats((await pool.query('SELECT * FROM normal_v1.totals')).rows)
}
