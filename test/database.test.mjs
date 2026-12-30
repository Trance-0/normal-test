// Opt in via RUN_PG_TESTS=1. Tests never use an existing database or read .env.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { classify, conditions, currentJoint, jointConditions, jointIds, legacyIds } from '../lib/experiment.mjs'
import { questions } from '../lib/model.mjs'

const docker = (...args) => execFileSync('docker',args,{encoding:'utf8',timeout:30000}).trim()
const random = () => randomBytes(32).toString('hex')
const jointInfo = n => ({n, questionCount:jointIds.length, ids:jointIds})
const hash = token => createHash('sha256').update(token).digest()
const commit = (salt,picks) => hash(salt+':'+JSON.stringify(picks,Object.keys(picks).sort())).toString('hex')
const month = 30*86400000
const replaced = ['solve','curiosity','decision','coping','open']
const preferences = ['inquiry','judgment','regulate','welcome']
const added = ['improve',...preferences]
const successful = Object.fromEntries(jointConditions.map(q=>[
  q.id,q.options.findIndex(option=>['observed','record'].includes(option.status)),
]))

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
    const {default:record} = await import('../pages/api/record.js')
    const {default:contribute} = await import('../pages/api/contribute.js')
    const {default:stats} = await import('../pages/api/stats.js')
    const {default:cleanup} = await import('../pages/api/cleanup.js')
    async function call(handler,method,token,body,query={},headers={}) {
      const response = {
        code:200, headers:{},
        setHeader(name,value) { this.headers[name] = value },
        status(code) { this.code = code; return this },
        end() {}, json(value) { this.body = JSON.parse(JSON.stringify(value)) },
      }
      const authorization = token ? {authorization:'Bearer '+token} : {}
      await handler({method,headers:{'content-type':'application/json',...authorization,...headers},body,query},response)
      assert.equal(response.headers['Cache-Control'],'no-store')
      if (handler === record || handler === contribute) {
        assert.equal(response.headers['X-Record-Status'],response.code === 404 ? 'absent' : undefined)
      }
      return response
    }
    await t.test('legacy records migrate from creation time, never from migration time', async () => {
      const token = random(), expired = random()
      await db.pool.query(`CREATE SCHEMA normal_v1;
        CREATE TABLE normal_v1.records (
          seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, token bytea UNIQUE NOT NULL,
          payload bytea NOT NULL CHECK (octet_length(payload) <= 16384),
          created timestamptz NOT NULL DEFAULT clock_timestamp()
        );`)
      await db.pool.query(`INSERT INTO normal_v1.records(token,payload,created) VALUES
        ($1,$3,now()-interval '20 days'),($2,$3,now()-interval '31 days')`,
        [hash(token),hash(expired),randomBytes(100)])
      await Promise.all([db.init(),db.init()])
      const old = await db.readRecord(token)
      assert.equal(old.expires-old.created,month)
      assert.equal(old.linked,false)
      assert.equal((await call(contribute,'POST',token,{browser:random(),picks:{correct:1},salt:random()})).code,409)
      assert.equal((await db.readRecord(token)).linked,false)
      assert.equal(await db.readRecord(expired),undefined)
      assert.equal((await call(record,'GET',expired,undefined,{meta:'1'})).code,404)
      assert.equal((await call(record,'PATCH',expired)).code,404)
      await db.cleanup()
      assert.equal((await db.pool.query('SELECT * FROM normal_v1.records')).rowCount,1)
      await db.forget(token)
    })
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
      await db.pool.query("UPDATE normal_v1.records SET expires = now() - interval '1 second'")
      assert.equal(await db.readRecord(next[1]), undefined)
      await db.cleanup()
      assert.equal((await db.pool.query('SELECT * FROM normal_v1.records')).rowCount, 0)
      await Promise.all(Array.from({length:8}, () => db.saveRecord(random(), payload)))
      assert.equal((await db.pool.query('SELECT * FROM normal_v1.records')).rowCount, 3)
      await assert.rejects(db.saveRecord(random(), Buffer.alloc(16385)))
      assert.deepEqual(await db.statistics(), {progress:0, versionProgress:0, joint:jointInfo(0), data:{}, choices:{}, choiceTotals:{}, associations:[]})
    })
    await t.test('metadata excludes ciphertext and renewal preserves creation, payload, and capacity priority', async () => {
      const [a,b,c,d] = [random(),random(),random(),random()]
      const payload = randomBytes(72).toString('base64')
      assert.equal((await call(record,'GET')).code,401)
      assert.equal((await call(record,'PATCH',a,{}, {}, {'sec-fetch-site':'cross-site'})).code,403)
      assert.equal((await call(record,'PUT',a)).code,405)
      assert.equal((await call(record,'POST',a,{payload,picks:{correct:1}})).code,400)
      const saved = await call(record,'POST',a,{payload})
      assert.equal(saved.code,201)
      assert.deepEqual(Object.keys(saved.body).sort(),['created','expires','linked'])
      assert.equal(Date.parse(saved.body.expires)-Date.parse(saved.body.created),month)
      assert.equal(saved.body.linked,false)
      assert.equal((await call(record,'POST',a,{payload})).code,409)
      assert.deepEqual((await call(record,'GET',a,undefined,{meta:'1'})).body,saved.body)
      assert.deepEqual((await call(record,'GET',a)).body,{...saved.body,payload})
      for (const token of [b,c]) await call(record,'POST',token,{payload})
      await db.pool.query(`UPDATE normal_v1.records SET created=now()-interval '51 days',
        expires=now()+interval '2 hours' WHERE token=$1`, [hash(a)])
      const older = await db.readRecord(a)
      assert.equal((await call(record,'PATCH',a,{expires:'2099-01-01'})).code,400)
      const start = Date.now()
      const renewed = await call(record,'PATCH',a)
      assert.equal(renewed.code,200)
      assert.equal(renewed.body.created,older.created.toISOString())
      assert.ok(Date.parse(renewed.body.expires) >= start+month-1000)
      assert.ok(Date.parse(renewed.body.expires) <= Date.now()+month+1000)
      await call(record,'POST',d,{payload})
      assert.deepEqual((await call(record,'GET',a)).body,{...renewed.body,payload})
      assert.equal((await call(record,'GET',b)).code,404)
      assert.equal((await call(record,'PATCH',b)).code,404)
      for (const token of [a,c,d]) {
        const removal = await call(record,'DELETE',token)
        assert.equal(removal.code,204)
        assert.equal(removal.headers['X-Record-Deletion'],'deleted')
        assert.equal((await call(record,'PATCH',token)).code,404)
        assert.equal((await call(record,'DELETE',token)).headers['X-Record-Deletion'],'absent')
      }
    })
    await t.test('concurrent retries, omitted answers, actual overlap, and permanent aggregate totals', async () => {
      const answers = Object.fromEntries(legacyIds.map(key => [key,1]))
      const vote = { browser:random(), answers }
      const writes = await Promise.all(Array.from({length:6}, () => db.submitVote(vote)))
      assert.equal(writes.filter(row => row.counted).length,1)
      const [a,b] = legacyIds
      const send = (overrides = {}) => db.submitVote({ browser:random(), answers:{...answers,...overrides} })
      await Promise.all(Array.from({length:48}, () => send({ [a]:0, [b]:0 })))
      assert.deepEqual(await db.statistics(), {progress:49, versionProgress:0, joint:jointInfo(0), data:{}, choices:{}, choiceTotals:{}, associations:[]})
      await send({ [a]:null })
      const stats = await db.statistics()
      assert.equal(stats.progress, 50)
      assert.equal(stats.data[a], undefined)
      assert.equal(stats.data.joint, undefined)
      assert.deepEqual(stats.data[b], {n:50, yes:2, rate:2/50})
      await send()
      const threshold = await db.statistics()
      assert.equal(threshold.data.joint, undefined)
      assert.deepEqual(threshold.joint,jointInfo(0))
      assert.equal(threshold.data.route,undefined)
      assert.deepEqual(threshold.choices,{})
      assert.deepEqual((await db.pool.query("SELECT positive,total FROM normal_v1.totals WHERE topic='joint'")).rows,
        [{positive:'2',total:'50'}])
      assert.deepEqual(threshold.data[a], {n:50, yes:2, rate:2/50})
      await db.pool.query("UPDATE normal_v1.voters SET expires = now() - interval '1 hour'")
      assert.ok((await db.submitVote(vote)).counted)
      await db.cleanup()
      assert.equal((await db.pool.query('SELECT * FROM normal_v1.voters')).rowCount, 1)
      assert.equal((await db.statistics()).progress,52)
    })
    await t.test('anonymous API accepts strict JSON once and rejects unrelated data, cross-site requests and empty answers', async () => {
      const { default: handler } = await import('../pages/api/contribute.js')
      const answers = Object.fromEntries(legacyIds.map(key => [key, 1]))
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
      assert.equal((await request({body:{...body, answers:Object.fromEntries(legacyIds.map(key => [key,null]))}})).code,400)
      assert.deepEqual((await request()).body,{counted:true})
      assert.deepEqual((await request()).body,{counted:false})
      assert.deepEqual((await request({body:{browser:body.browser,picks:{correct:0}}})).body,{counted:false})
      assert.equal((await request({body:{browser:random(),picks:{setback:4}}})).code,400)
      assert.equal((await request({body:{browser:random(),picks:{correct:0,setback:0}}})).code,400)
      for (const id of replaced) {
        assert.equal((await request({body:{browser:random(),picks:{[id]:1}}})).code,400)
        assert.equal((await request({body:{browser:random(),picks:{improve:1,[id]:1}}})).code,400)
      }
      assert.equal((await request({body:{browser:random(),picks:{correct:0,note:'private'}}})).code,400)
      assert.equal((await request({body:{browser:random(),picks:{correct:0},answers}})).code,400)
      assert.equal((await request({body:{browser:random(),picks:{repair:0}}})).code,400)
      assert.equal((await request({body:{browser:random(),picks:{route:0}}})).code,400)
      assert.equal((await request({body:{browser:random(),picks:{promise:4,repair:1}}})).code,400)
      assert.equal((await db.statistics()).progress,53)
    })
    await t.test('choice counts and browser marker roll back together if a counter write fails', async () => {
      const before = await db.statistics()
      const vote = {browser:random(),picks:{correct:0,hobby:1}}
      await db.pool.query("ALTER TABLE normal_v1.choice_totals ADD CONSTRAINT simulate_failure CHECK (topic <> 'hobby')")
      await assert.rejects(db.submitVote(vote),{code:'23514'})
      assert.deepEqual(await db.statistics(),before)
      await db.pool.query('ALTER TABLE normal_v1.choice_totals DROP CONSTRAINT simulate_failure')
      const writes = await Promise.all(Array.from({length:5},()=>db.submitVote(vote)))
      assert.equal(writes.filter(row=>row.counted).length,1)
      const answers = Object.fromEntries(legacyIds.map(key=>[key,1]))
      assert.deepEqual(await db.submitVote({browser:vote.browser,answers}),{counted:false})
      assert.deepEqual((await db.statistics()).choiceTotals,{correct:1,hobby:1})
    })
    await t.test('actual distributions wait for 50 selections, independently of legacy flags and eligibility', async () => {
      const send = picks => db.submitVote({browser:random(),picks})
      await Promise.all(Array.from({length:48}, () => send({correct:3,hobby:3,promise:4})))
      const before = await db.statistics()
      assert.deepEqual(before.choiceTotals,{correct:49,hobby:49,promise:48})
      assert.deepEqual(before.choices,{})
      assert.equal(before.data.correct.n,53)
      await send({correct:3})
      const after = await db.statistics()
      assert.deepEqual(after.choices,{correct:{n:50,counts:[1,0,0,49]}})
      assert.deepEqual(after.data,before.data)
      const {default:contribute} = await import('../pages/api/contribute.js')
      const {default:stats} = await import('../pages/api/stats.js')
      const response = { setHeader() {}, json(body) { this.body = body } }
      await contribute({method:'POST',headers:{'content-type':'application/json'},
        body:{browser:random(),picks:{hobby:0}}},response)
      assert.deepEqual(response.body,{counted:true})
      await stats({method:'GET'},response)
      assert.deepEqual(response.body.choices.hobby,{n:50,counts:[1,1,0,48]})
      assert.equal(response.body.data.hobby.n,before.data.hobby.n+1)
      assert.equal(response.body.data.setback,undefined)
      assert.equal(response.body.data.promise,undefined)
      assert.equal(response.body.choiceTotals.promise,48)
      assert.equal(response.body.choiceTotals.repair,undefined)
      assert.equal(response.body.progress,104)
      assert.deepEqual(response.body.joint,jointInfo(0))
    })
    await t.test('joint excludes the follow-up, includes promise, and requires all 17 core answers', async () => {
      const positive = successful
      const send = overrides => db.submitVote({browser:random(),picks:{...positive,...overrides}})
      // No extra work, skipped follow-up, and an explicit negative follow-up
      // all contribute equally to the estimate for the 17 core conditions.
      await Promise.all(Array.from({length:47},()=>send({})))
      await send({repair:3})
      await send({repair:2})
      const before = await db.statistics()
      assert.deepEqual(before.joint,jointInfo(49))
      assert.equal(before.data.joint,undefined)
      assert.equal(before.data.repair,undefined)
      assert.equal(before.choiceTotals.repair,2)
      assert.equal(before.data.promise,undefined)
      assert.equal(before.choices.promise.n,97)
      await send({correct:2})
      const final = await db.statistics()
      assert.deepEqual(final.joint,jointInfo(50))
      assert.deepEqual(final.data.joint,{n:50,yes:49,rate:49/50})
      assert.deepEqual(final.data.promise,{n:50,yes:50,rate:1})
      assert.equal(final.data.correct.n,103)
      assert.equal(final.choices.correct.n,100)
      assert.equal(final.progress,154)
      const {promise, ...skipped} = positive
      await db.submitVote({browser:random(),picks:skipped})
      await send({promise:4})
      await send({correct:3})
      const partial = await db.statistics()
      assert.equal(partial.progress,157)
      assert.deepEqual(partial.data.joint,final.data.joint)
      assert.deepEqual(partial.joint,final.joint)
      assert.deepEqual(partial.data.promise,{n:51,yes:51,rate:1})
      await send({promise:1})
      const {default:stats} = await import('../pages/api/stats.js')
      const response = { setHeader() {}, json(body) { this.body = body } }
      await stats({method:'GET'},response)
      assert.deepEqual(response.body.joint,jointInfo(51))
      assert.deepEqual(response.body.data.joint,{n:51,yes:49,rate:49/51})
      assert.equal(response.body.data.route,undefined)
      assert.equal(response.body.data.setback,undefined)
      assert.deepEqual((await db.pool.query(
        'SELECT total, positive FROM normal_v1.totals WHERE topic=$1',[currentJoint]
      )).rows,[{total:'51',positive:'49'}])
      assert.deepEqual((await db.pool.query(
        "SELECT column_name FROM information_schema.columns WHERE table_schema='normal_v1' AND table_name='choice_totals' ORDER BY ordinal_position"
      )).rows.map(row=>row.column_name),['topic','option_index','total'])
    })
    await t.test('follow-up selections and eligible outcomes reach their thresholds independently', async () => {
      const send = () => db.submitVote({browser:random(),picks:{promise:1,repair:0}})
      await Promise.all(Array.from({length:48},send))
      const before = await db.statistics()
      assert.deepEqual(before.choices.repair,{n:50,counts:[48,0,1,1,0]})
      assert.equal(before.data.repair,undefined)
      await send()
      const after = await db.statistics()
      assert.deepEqual(after.data.repair,{n:50,yes:49,rate:49/50})
      assert.deepEqual(after.data.joint,before.data.joint)
      assert.deepEqual(after.joint,before.joint)
    })
    await t.test('simultaneous old and new clients share one marker, and subsequent reads are idempotent', async () => {
      const before = await db.statistics()
      const browser = random()
      const answers = Object.fromEntries(legacyIds.map(id=>[id,1]))
      const votes = [{browser,answers},{browser,picks:{correct:0}}]
      const results = await Promise.all(votes.map(vote=>db.submitVote(vote)))
      assert.equal(results.filter(r=>r.counted).length,1)
      const after = await db.statistics()
      assert.equal(after.progress,before.progress+1)
      assert.equal(after.data.correct.n,before.data.correct.n+1)
      assert.equal(after.choiceTotals.correct,before.choiceTotals.correct+Number(results[1].counted))
      assert.deepEqual(after.joint,before.joint)
      assert.deepEqual(await Promise.all(votes.map(vote=>db.submitVote(vote))),[{counted:false},{counted:false}])
      await db.init()
      assert.deepEqual(await db.statistics(),after)
    })
    await t.test('v2 and v3 share unchanged counts while withdrawals use the original question and joint', async () => {
      // Recreate a pre-removal snapshot in the disposable database. All 50
      // ballots agree except for the archived reflection on the linked one.
      await db.pool.query('TRUNCATE normal_v1.totals, normal_v1.choice_totals, normal_v1.pair_totals, normal_v1.voters')
      const token = random()
      const v2Core = Object.keys(db.v2Rules).filter(id=>id!=='repair')
      const active = {...Object.fromEntries(v2Core.map(id=>[id,db.v2Rules[id].indexOf(1)])),repair:2}
      const picks = {...active,setback:4}
      const flags = {...Object.fromEntries(v2Core.map(id=>[id,1])),repair:0,[db.v2Joint]:1,sample:1,'sample:v2':1}
      await db.pool.query(`INSERT INTO normal_v1.records(token,payload,vote_digest,vote_version)
        VALUES ($1,$2,$3,2)`,[hash(token),randomBytes(72),Buffer.from(commit(token,picks),'hex')])
      await db.pool.query(`INSERT INTO normal_v1.totals(topic,positive,total)
        SELECT key,value::int*50,50 FROM jsonb_each_text($1::jsonb)`,[flags])
      await db.pool.query(`INSERT INTO normal_v1.choice_totals(topic,option_index,total)
        SELECT key,value::int,50 FROM jsonb_each_text($1::jsonb)
        UNION ALL VALUES ('setback',0,49),('setback',4,1)`,[active])
      const checkCounters = async n => {
        const totals = await db.pool.query('SELECT topic,positive::int,total::int FROM normal_v1.totals WHERE total>0')
        assert.equal(totals.rowCount,Object.keys(flags).length)
        for (const {topic,positive,total} of totals.rows) {
          assert.equal(total,n,topic)
          assert.equal(positive,n*flags[topic],topic)
        }
        const choices = await db.pool.query('SELECT topic,option_index,total::int FROM normal_v1.choice_totals')
        const expected = Object.fromEntries(Object.entries(active).map(([id,i])=>[id+':'+i,n]))
        expected['setback:0'] = 49
        if (n===50) expected['setback:4'] = 1
        assert.deepEqual(Object.fromEntries(choices.rows.map(row=>[row.topic+':'+row.option_index,row.total])),expected)
      }
      const before = (await call(stats,'GET')).body
      assert.deepEqual(before.joint,jointInfo(0))
      assert.equal(before.data.joint,undefined)
      assert.equal(before.versionProgress,50)
      assert.deepEqual(before.associations,[])
      assert.deepEqual(before.data.repair,{n:50,yes:0,rate:0})
      for (const table of [before.choices,before.choiceTotals,before.data]) {
        for (const id of ['setback',...replaced,...added]) assert.ok(!Object.hasOwn(table,id))
      }
      assert.equal((await call(contribute,'POST',token,{browser:random(),salt:random(),picks})).code,400)
      for (const wrong of [active,{...picks,setback:0},{...picks,solve:1},{...successful,repair:2}]) {
        assert.equal((await call(record,'DELETE',token,{picks:wrong})).code,409)
      }
      assert.equal((await call(record,'PATCH',token)).body.linked,true)
      await checkCounters(50)
      const fresh = random(), salt = random()
      await db.saveRecord(fresh,randomBytes(72),commit(salt,successful))
      assert.deepEqual(await db.submitVote({browser:random(),picks:successful,salt},fresh),{counted:true})
      const combined = await db.statistics()
      assert.equal(combined.versionProgress,51)
      assert.equal(combined.progress,51)
      assert.equal(combined.associations.length,136)
      assert.ok(combined.associations.every(pair=>pair.n===1 && pair.v===null))
      for (const id of replaced) {
        assert.equal(combined.choiceTotals[id],undefined)
        assert.equal(combined.data[id],undefined)
      }
      for (const id of added) {
        assert.equal(combined.choiceTotals[id],1)
        assert.equal(combined.data[id],undefined)
      }
      assert.deepEqual(combined.data.correct,{n:51,yes:51,rate:1})
      assert.equal(combined.choices.correct.n,51)
      assert.deepEqual(combined.joint,jointInfo(1))
      assert.equal(combined.data.joint,undefined)
      const deleted = await call(record,'DELETE',token,{picks})
      assert.equal(deleted.code,204)
      assert.equal(deleted.headers['X-Record-Deletion'],'withdrawn')
      assert.equal((await call(record,'DELETE',token,{picks})).headers['X-Record-Deletion'],'absent')
      const remaining = await db.statistics()
      assert.equal(remaining.progress,50)
      assert.deepEqual(remaining.associations,combined.associations)
      assert.equal(remaining.versionProgress,50)
      for (const id of added) assert.equal(remaining.choiceTotals[id],1)
      assert.deepEqual(remaining.joint,jointInfo(1))
      assert.deepEqual(remaining.data.correct,{n:50,yes:50,rate:1})
      assert.equal(remaining.choices.correct.n,50)
      assert.equal(remaining.data.repair,undefined)
      assert.equal(await db.forget(fresh,successful),'withdrawn')
      await checkCounters(49)
      const after = (await call(stats,'GET')).body
      assert.equal(after.versionProgress,49)
      assert.deepEqual(after.associations,[])
      assert.deepEqual(after.data,{})
      assert.deepEqual(after.choices,{})
      assert.deepEqual(after.joint,jointInfo(0))
    })
    await t.test('a linked deletion can cross below every publication threshold; a browser cannot vote again', async () => {
      // Independent 49-ballot fixture in this disposable PostgreSQL instance.
      await db.pool.query('TRUNCATE normal_v1.totals, normal_v1.choice_totals, normal_v1.pair_totals, normal_v1.voters')
      const picks = {...successful,repair:2}
      await Promise.all(Array.from({length:49},()=>db.submitVote({browser:random(),picks})))
      const before = (await call(stats,'GET')).body
      assert.equal(before.versionProgress,49)
      assert.deepEqual(before.data,{})
      assert.deepEqual(before.choices,{})
      const token = random(), browser = random()
      const vote = {browser,picks,salt:random()}
      const payload = randomBytes(100).toString('base64')
      assert.equal((await call(contribute,'POST','malformed',vote)).code,401)
      assert.equal((await call(contribute,'POST',token,vote)).code,404)
      assert.equal((await call(record,'POST',token,{payload,commitment:'invalid'})).code,400)
      const commitment = commit(vote.salt,picks)
      assert.equal((await call(record,'POST',token,{payload,commitment})).code,201)
      assert.equal((await call(contribute,'POST',undefined,vote)).code,400)
      assert.equal((await call(contribute,'POST',token,{browser,picks})).code,400)
      assert.equal((await call(contribute,'POST',token,{...vote,salt:random()})).code,409)
      assert.equal((await call(contribute,'POST',token,{...vote,picks:{...picks,repair:0}})).code,409)
      assert.equal((await db.readRecord(token)).linked,false)
      assert.deepEqual(await db.statistics(),before)
      const answers = Object.fromEntries(legacyIds.map(id=>[id,1]))
      assert.equal((await call(contribute,'POST',token,{browser,answers})).code,400)
      assert.deepEqual((await call(contribute,'POST',token,vote)).body,{counted:true})
      assert.deepEqual((await call(contribute,'POST',token,{...vote,browser:random()})).body,{counted:false})
      const linked = (await call(record,'GET',token)).body
      assert.equal(linked.linked,true)
      assert.equal(linked.payload,payload)
      const meta = (await call(record,'GET',token,undefined,{meta:'1'})).body
      assert.deepEqual(meta,{created:linked.created,expires:linked.expires,linked:true})
      const renewed = (await call(record,'PATCH',token,{})).body
      assert.equal(renewed.linked,true)
      assert.equal(renewed.created,linked.created)
      const stored = (await db.pool.query('SELECT * FROM normal_v1.records WHERE token=$1',[hash(token)])).rows[0]
      assert.deepEqual(Object.keys(stored).sort(),['created','expires','payload','seq','token','vote_digest','vote_version'])
      assert.deepEqual(stored.payload,Buffer.from(payload,'base64'))
      assert.equal(stored.vote_digest.length,32)
      assert.notDeepEqual(stored.vote_digest,hash(token))
      assert.equal(stored.vote_version,4)
      assert.equal(stored.vote_digest.toString('hex'),commit(token,picks))
      assert.notEqual(stored.vote_digest.toString('hex'),commitment)
      const after = (await call(stats,'GET')).body
      assert.equal(after.versionProgress,50)
      assert.equal(after.progress,50)
      assert.equal(after.associations.length,136)
      assert.ok(after.associations.every(p=>p.n===50 && p.v===null && p.left!=='repair' && p.right!=='repair'))
      assert.deepEqual(after.data.joint,{n:50,yes:50,rate:1})
      assert.deepEqual(after.data.repair,{n:50,yes:0,rate:0})
      for (const [id,index] of Object.entries(picks)) {
        assert.equal(after.choices[id].counts[index],50)
        assert.equal(after.data[id].n,50)
      }
      for (const body of [undefined,{}, {picks:{}}, {picks:{...picks,repair:0}}, {picks:{...picks,unknown:1}}]) {
        assert.equal((await call(record,'DELETE',token,body)).code,409)
      }
      assert.deepEqual((await call(record,'GET',token,undefined,{meta:'1'})).body,renewed)
      assert.deepEqual(await db.statistics(),after)
      // A second browser only needs the record credential and decrypted picks.
      const reversed = Object.fromEntries(Object.entries(picks).reverse())
      const deleted = await Promise.all(Array.from({length:4},()=>call(record,'DELETE',token,{picks:reversed})))
      assert.ok(deleted.every(row=>row.code===204))
      assert.deepEqual(deleted.map(r=>r.headers['X-Record-Deletion']).sort(),['absent','absent','absent','withdrawn'])
      assert.equal((await call(record,'GET',token)).code,404)
      assert.equal((await call(record,'PATCH',token)).code,404)
      assert.deepEqual((await call(contribute,'POST',undefined,{browser,picks})).body,{counted:false})
      assert.deepEqual((await call(stats,'GET')).body,before)
    })
    await t.test('a later scoring edit or shorter option list cannot prevent removal of a v3 vote', async () => {
      const before = await db.statistics()
      const token = random(), salt = random()
      const picks = {...successful,repair:4}
      await db.saveRecord(token,randomBytes(64),commit(salt,picks))
      assert.deepEqual(await db.submitVote({browser:random(),picks,salt},token),{counted:true})
      const correct = questions.find(q=>q.id==='correct')
      const repair = questions.find(q=>q.id==='repair')
      const original = correct.options, options = repair.options
      try {
        correct.options = original.map(option=>({...option,status:'discuss'}))
        repair.options = options.slice(0,-1)
        assert.equal(db.validVote({browser:random(),picks}),false)
        assert.equal((await call(record,'DELETE',token,{picks})).code,204)
      } finally {
        correct.options = original
        repair.options = options
      }
      assert.deepEqual(await db.statistics(),before)
      assert.equal(await db.readRecord(token),undefined)
    })
    await t.test('failed binding or withdrawal rolls back record, marker, counters and singletons', async () => {
      const before = await db.statistics()
      const token = random(), other = random()
      const picks = {correct:3,odds:0,hobby:1}
      const vote = {browser:random(),picks,salt:random()}
      await db.saveRecord(token,randomBytes(72),commit(vote.salt,picks))
      await db.saveRecord(other,randomBytes(72),commit(vote.salt,picks))
      await db.pool.query(`ALTER TABLE normal_v1.choice_totals ADD CONSTRAINT simulate_failure
        CHECK (topic <> 'correct' OR option_index <> 3)`)
      assert.equal((await call(contribute,'POST',token,vote)).code,503)
      assert.equal((await db.readRecord(token)).linked,false)
      assert.deepEqual(await db.statistics(),before)
      await db.pool.query('ALTER TABLE normal_v1.choice_totals DROP CONSTRAINT simulate_failure')
      assert.deepEqual(await db.submitVote(vote,token),{counted:true})
      assert.deepEqual(await db.submitVote(vote,other),{counted:false})
      assert.equal((await db.readRecord(other)).linked,false)
      const after = await db.statistics()
      await db.forget(other,picks)
      assert.deepEqual(await db.statistics(),after)
      await db.pool.query(`CREATE FUNCTION deny_deletion() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'simulated'; END; $$ LANGUAGE plpgsql;
        CREATE TRIGGER deny_deletion BEFORE DELETE ON normal_v1.choice_totals
        FOR EACH ROW EXECUTE FUNCTION deny_deletion()`)
      assert.equal((await call(record,'DELETE',token,{picks})).code,503)
      assert.equal((await db.readRecord(token)).linked,true)
      assert.deepEqual(await db.statistics(),after)
      await db.pool.query('DROP TRIGGER deny_deletion ON normal_v1.choice_totals')
      await db.forget(token,picks)
      assert.deepEqual(await db.statistics(),before)
    })
    await t.test('concurrent linking, renewal and deletion never leave duplicate or orphan votes', async () => {
      const before = await db.statistics()
      const token = random(), picks = {promise:4,correct:2}, salt = random()
      await db.saveRecord(token,randomBytes(64),commit(salt,picks))
      const writes = await Promise.all(Array.from({length:5},()=>db.submitVote({browser:random(),picks,salt},token)))
      assert.equal(writes.filter(result=>result.counted).length,1)
      await Promise.all([db.renewRecord(token), db.forget(token,picks), db.renewRecord(token)])
      assert.equal(await db.readRecord(token),undefined)
      assert.deepEqual(await db.statistics(),before)
      const next = random()
      await db.saveRecord(next,randomBytes(64),commit(salt,picks))
      await Promise.all([db.forget(next,picks),db.submitVote({browser:random(),picks,salt},next)])
      assert.equal(await db.readRecord(next),undefined)
      assert.deepEqual(await db.statistics(),before)
    })
    await t.test('expiration, scheduled cleanup and capacity eviction retain aggregate votes', async () => {
      const token = random(), picks = {correct:3}, salt = random()
      await db.saveRecord(token,randomBytes(64),commit(salt,picks))
      await db.submitVote({browser:random(),picks,salt},token)
      const after = await db.statistics()
      await db.pool.query("UPDATE normal_v1.records SET expires=now()-interval '1 second' WHERE token=$1",[hash(token)])
      assert.equal((await call(record,'GET',token)).code,404)
      assert.equal((await call(record,'PATCH',token)).code,404)
      const expiredDeletion = await call(record,'DELETE',token,{picks})
      assert.equal(expiredDeletion.code,204)
      assert.equal(expiredDeletion.headers['X-Record-Deletion'],'absent')
      assert.equal((await db.pool.query('SELECT seq FROM normal_v1.records WHERE token=$1',[hash(token)])).rowCount,0)
      assert.equal((await call(contribute,'POST',token,{browser:random(),picks,salt})).code,404)
      process.env.CRON_SECRET = random()
      assert.equal((await call(cleanup,'GET',random())).code,401)
      assert.equal((await call(cleanup,'GET',process.env.CRON_SECRET)).code,204)
      assert.equal((await db.pool.query('SELECT * FROM normal_v1.records WHERE token=$1',[hash(token)])).rowCount,0)
      assert.deepEqual(await db.statistics(),after)
      const oldest = random()
      await db.saveRecord(oldest,randomBytes(64),commit(salt,picks))
      await db.submitVote({browser:random(),picks,salt},oldest)
      const beforeTrim = await db.statistics()
      for (let i=0;i<3;i++) await db.saveRecord(random(),randomBytes(64))
      assert.equal(await db.readRecord(oldest),undefined)
      assert.deepEqual(await db.statistics(),beforeTrim)
    })
    await t.test('real vault can renew and delete a linked record on a second device with only a backup key', async t => {
      const vault = await import('../lib/vault.mjs')
      const before = await db.statistics()
      const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage')
      const browserA = new Map(), browserB = new Map()
      let local = browserA
      Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
        getItem:key=>local.get(key) ?? null, setItem:(key,value)=>local.set(key,String(value)),
        removeItem:key=>local.delete(key),
      }})
      t.after(()=>{
        if (original) Object.defineProperty(globalThis,'localStorage',original)
        else delete globalThis.localStorage
      })
      const requests = []
      t.mock.method(globalThis,'fetch',async (path,options) => {
        const url = new URL(path,'http://localhost')
        const handler = {'/api/record':record,'/api/contribute':contribute}[url.pathname]
        assert.ok(handler)
        const headers = Object.fromEntries(new Headers(options.headers))
        const body = options.body && JSON.parse(options.body)
        requests.push({method:options.method,headers,body})
        const response = await call(handler,options.method,null,body,Object.fromEntries(url.searchParams),headers)
        return new Response(JSON.stringify(response.body),{status:response.code,headers:response.headers})
      })
      const answers = {correct:{choice:1,note:'private text'},promise:{choice:0},repair:{choice:3},improve:{choice:4}}
      const saved = await vault.archive(answers,'choice')
      assert.deepEqual(Object.keys(requests.at(-1).body).sort(),['commitment','payload'])
      assert.equal(requests.at(-1).body.commitment,commit(saved.salt,saved.picks))
      assert.ok(!JSON.stringify(requests).includes(saved.salt))
      assert.deepEqual(await vault.contribute(answers,saved),{counted:true})
      assert.equal((await db.statistics()).versionProgress,before.versionProgress+1)
      local = browserB
      assert.equal(vault.getKeys().length,0)
      assert.equal((await vault.restore(saved.key)).answers.correct.note,'private text')
      assert.equal((await vault.metadata(saved.key)).linked,true)
      assert.equal((await vault.renew(saved.key)).created,saved.created)
      assert.equal(await vault.remove(saved.key),'withdrawn')
      assert.deepEqual(requests.at(-1).body,{picks:{correct:1,promise:0,repair:3,improve:4}})
      assert.deepEqual(await db.statistics(),before)
      assert.equal(vault.getKeys().length,0)
      local = browserA
      assert.equal(vault.contributed(),true)
      await assert.rejects(vault.metadata(saved.key),vault.MissingRecordError)
      assert.equal(vault.getKeys().length,0)
      const unlinked = await vault.archive(answers,'choice')
      assert.equal(await vault.remove(unlinked.key),'deleted')
      assert.equal(requests.at(-1).body,undefined)
      const wire = JSON.stringify(requests)
      for (const secret of [saved.key,unlinked.key,'private text']) assert.ok(!wire.includes(secret))
    })
    await t.test('pair thresholds count actual joint answers, old v3 withdrawals leave pairs unchanged', async () => {
      await db.pool.query('TRUNCATE normal_v1.totals, normal_v1.choice_totals, normal_v1.pair_totals, normal_v1.voters')
      const columns = await db.pool.query(`SELECT column_name FROM information_schema.columns
        WHERE table_schema='normal_v1' AND table_name='pair_totals' ORDER BY ordinal_position`)
      assert.deepEqual(columns.rows.map(x=>x.column_name),['topic','other_topic','option_index','other_index','total'])
      const send = picks=>db.submitVote({browser:random(),picks})
      const picks = {welcome:2,inquiry:2}
      // Both categories qualify. The association is between actual choices,
      // not the two binary results, which have no variation here.
      await Promise.all(Array.from({length:49},(_,i)=>send(i<25?{inquiry:0,welcome:0}:picks)))
      await send({inquiry:1,welcome:4})
      await send({welcome:3,inquiry:4})
      await send({inquiry:2})
      await send({promise:0,repair:1})
      const before = await db.statistics()
      assert.deepEqual(before.associations,[{left:'inquiry',right:'welcome',n:49,v:null}])
      assert.equal(before.choices.inquiry.n,52)
      assert.equal(before.choices.welcome.n,51)
      const token = random(), salt = random()
      await db.saveRecord(token,randomBytes(64),commit(salt,picks))
      const vote = {browser:random(),picks,salt}
      assert.deepEqual(await db.submitVote(vote,token),{counted:true})
      assert.deepEqual(await db.submitVote(vote,token),{counted:false})
      const after = (await call(stats,'GET')).body
      assert.deepEqual(after.associations,[{left:'inquiry',right:'welcome',n:50,v:1}])
      assert.deepEqual((await db.pool.query(`SELECT option_index,other_index,total::int
        FROM normal_v1.pair_totals ORDER BY option_index`)).rows,[
        {option_index:0,other_index:0,total:25},{option_index:2,other_index:2,total:25},
      ])
      // A linked development v3 record contributed to identical option cells
      // but predates pair collection. Only legacy counters may be decremented.
      const old = random()
      await db.pool.query(`INSERT INTO normal_v1.records(token,payload,vote_digest,vote_version)
        VALUES ($1,$2,$3,3)`,[hash(old),randomBytes(64),Buffer.from(commit(old,picks),'hex')])
      await db.pool.query(`UPDATE normal_v1.totals SET total=total+1, positive=positive+1
        WHERE topic IN ('sample','sample:v3','inquiry','welcome');
        UPDATE normal_v1.choice_totals SET total=total+1
        WHERE topic IN ('inquiry','welcome') AND option_index=2`)
      assert.equal((await db.statistics()).progress,after.progress+1)
      assert.equal(await db.forget(old,picks),'withdrawn')
      assert.deepEqual(await db.statistics(),after)
      assert.equal(await db.forget(token,picks),'withdrawn')
      assert.deepEqual(await db.statistics(),before)
    })
    await t.test('pair write errors and missing cells roll back every part of a linked vote or withdrawal',async ()=>{
      const before = await db.statistics()
      const picks = {hobby:1,inquiry:0,welcome:0}
      const vote = {browser:random(),salt:random(),picks}
      const token = random()
      await db.saveRecord(token,randomBytes(64),commit(vote.salt,picks))
      await db.pool.query("ALTER TABLE normal_v1.pair_totals ADD CONSTRAINT simulate_failure CHECK (topic <> 'hobby')")
      await assert.rejects(db.submitVote(vote,token),{code:'23514'})
      assert.equal((await db.readRecord(token)).linked,false)
      assert.deepEqual(await db.statistics(),before)
      await db.pool.query('ALTER TABLE normal_v1.pair_totals DROP CONSTRAINT simulate_failure')
      assert.deepEqual(await db.submitVote(vote,token),{counted:true})
      const after = await db.statistics()
      assert.equal(after.associations.length,3)
      // Drop one singleton to check that an incomplete rollback cannot
      // silently delete the record or decrement any of the remaining cells.
      await db.pool.query("DELETE FROM normal_v1.pair_totals WHERE topic='hobby' AND other_topic='welcome'")
      const incomplete = await db.statistics()
      await assert.rejects(db.forget(token,picks),/Missing pair totals/)
      assert.equal((await db.readRecord(token)).linked,true)
      assert.deepEqual(await db.statistics(),incomplete)
      await db.pool.query("INSERT INTO normal_v1.pair_totals VALUES ('hobby','welcome',1,0,1)")
      assert.deepEqual(await db.statistics(),after)
      assert.equal(await db.forget(token,picks),'withdrawn')
      assert.deepEqual(await db.statistics(),before)
    })
  } finally { await db.pool.end() }
})

test('active criteria match v3 and retain the exact v2 counters for withdrawals', async () => {
  const {v2Rules,v2Joint,v3Rules,v3Joint} = await import('../server/db.mjs')
  assert.equal(jointIds.length,17)
  assert.equal(questions.length,18)
  assert.deepEqual(questions.filter(q=>!jointIds.includes(q.id)).map(q=>q.id),['repair'])
  assert.equal(currentJoint,v3Joint)
  assert.equal(v2Joint,'joint:v2:' + legacyIds.filter(id=>id!=='route').concat('promise').sort().join(','))
  for (const id of replaced) {
    assert.deepEqual(v2Rules[id],[1,1,0,null])
    assert.equal(v3Rules[id],undefined)
  }
  assert.deepEqual(v3Rules.improve,[1,1,0,null,null])
  for (const id of preferences) assert.deepEqual(v3Rules[id],[1,1,1,0,null])
  for (const id of added) assert.equal(v2Rules[id],undefined)
  assert.deepEqual(conditions.map(q=>q.id).sort(),Object.keys(v3Rules).sort())
  for (const q of conditions) {
    assert.ok(Object.isFrozen(v3Rules[q.id]))
    if (!added.includes(q.id)) assert.deepEqual(v3Rules[q.id],v2Rules[q.id])
    const observed = q.options.map((_,choice)=>classify({promise:{choice:0},[q.id]:{choice}})[q.id])
    assert.deepEqual(observed,v3Rules[q.id],q.id)
  }
})
