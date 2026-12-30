// Opt in via RUN_PG_TESTS=1. Tests never use an existing database or read .env.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { allIds } from '../lib/experiment.mjs'

const docker = (...args) => execFileSync('docker',args,{encoding:'utf8',timeout:30000}).trim()
const random = () => randomBytes(32).toString('hex')

test('isolated PostgreSQL 15 persistence', {skip: process.env.RUN_PG_TESTS !== '1'}, async t => {
  const password = random()
  const id = docker('run','--pull=never','-d','--rm','-p','127.0.0.1::5432','-e','POSTGRES_PASSWORD=' + password,'postgres:15')
  assert.match(id, /^[0-9a-f]{64}$/)
  t.after(() => docker('stop','-t','1',id))
  const addr = docker('port',id,'5432/tcp')
  assert.match(addr, /^127\.0\.0\.1:\d+$/)
  process.env.DATABASE_URL = 'postgresql://postgres:' + password + '@' + addr + '/postgres'
  process.env.MAX_RECORDS = '3'
  for (let i=0; i<60; ++i) {
    try { docker('exec',id,'pg_isready','-h','127.0.0.1','-U','postgres'); break }
    catch { await wait(200) }
  }
  const db = await import('../server/db.mjs')
  try {
    await t.test('concurrent saves, retries, sparse IDs, expiry, deletion and hard row cap', async () => {
      const payload = randomBytes(80)
      const token = random()
      const writes = await Promise.all(Array.from({length:4}, () => db.saveRecord(token, payload)))
      assert.equal(writes.filter(row => row.duplicate).length, 3)
      assert.equal((await db.readRecord(token)).payload, payload.toString('base64'))
      assert.equal(await db.readRecord(random()), undefined)
      const next = [random(), random(), random()]
      for (const key of next) await db.saveRecord(key, payload)
      assert.equal(await db.readRecord(token), undefined)
      assert.ok(await db.readRecord(next[0]))
      await db.forget(next[0])
      assert.equal(await db.readRecord(next[0]), undefined)
      await db.pool.query("UPDATE normal_v1.records SET created = now() - interval '31 days'")
      assert.equal(await db.readRecord(next[1]), undefined)
      await db.cleanup()
      assert.equal((await db.pool.query('SELECT * FROM normal_v1.records')).rowCount, 0)
      await Promise.all(Array.from({length:8}, () => db.saveRecord(random(), payload)))
      assert.equal((await db.pool.query('SELECT * FROM normal_v1.records')).rowCount, 3)
      await assert.rejects(db.saveRecord(random(), Buffer.alloc(16385)))
      assert.deepEqual(await db.statistics(), {progress:0, data:{}})
    })
    await t.test('concurrent retries, omitted answers, actual overlap, and permanent aggregate totals', async () => {
      const answers = Object.fromEntries(allIds.map(key => [key,1]))
      const vote = { browser:random(), answers }
      const writes = await Promise.all(Array.from({length:6}, () => db.submitVote(vote)))
      assert.equal(writes.filter(row => row.counted).length,1)
      const [a,b] = allIds
      const send = (overrides = {}) => db.submitVote({ browser:random(), answers:{...answers,...overrides} })
      await Promise.all(Array.from({length:48}, () => send({ [a]:0, [b]:0 })))
      assert.deepEqual(await db.statistics(), {progress:49, data:{}})
      await send({ [a]:null })
      const stats = await db.statistics()
      assert.equal(stats.progress, 50)
      assert.equal(stats.data[a], undefined)
      assert.equal(stats.data.joint, undefined)
      assert.deepEqual(stats.data[b], {n:50, yes:2, rate:2/50})
      await send()
      const threshold = await db.statistics()
      assert.deepEqual(threshold.data.joint, {n:50, yes:2, rate:2/50})
      assert.deepEqual(threshold.data[a], {n:50, yes:2, rate:2/50})
      await db.pool.query("UPDATE normal_v1.voters SET expires = now() - interval '1 hour'")
      assert.ok((await db.submitVote(vote)).counted)
      await db.cleanup()
      assert.equal((await db.pool.query('SELECT * FROM normal_v1.voters')).rowCount, 1)
      assert.equal((await db.statistics()).progress,52)
    })
    await t.test('anonymous API accepts strict JSON once and rejects unrelated data, cross-site requests and empty answers', async () => {
      const { default: handler } = await import('../pages/api/contribute.js')
      const answers = Object.fromEntries(allIds.map(key => [key, 1]))
      const body = { browser: random(), answers }
      async function request(overrides = {}) {
        const response = {
          code: 200, headers: {},
          setHeader(name, value) { this.headers[name] = value },
          status(code) { this.code = code; return this },
          json(data) { this.body = data },
          end() {},
        }
        await handler({ method:'POST', headers:{'content-type':'application/json; charset=utf-8'}, body, ...overrides }, response)
        assert.equal(response.headers['Cache-Control'], 'no-store')
        return response
      }
      assert.equal((await request({method:'GET'})).code,405)
      assert.equal((await request({headers:{'sec-fetch-site':'cross-site'}})).code,403)
      assert.equal((await request({headers:{'content-type':'text/plain'}})).code,415)
      assert.equal((await request({body:{...body, note:'not allowed'}})).code,400)
      assert.equal((await request({body:{...body, answers:Object.fromEntries(allIds.map(key => [key,null]))}})).code,400)
      assert.deepEqual((await request()).body,{counted:true})
      assert.deepEqual((await request()).body,{counted:false})
      assert.equal((await db.statistics()).progress,53)
    })
  } finally { await db.pool.end() }
})
