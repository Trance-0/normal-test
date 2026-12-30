import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { archive, contribute, contributed, getKeys, metadata, MissingRecordError, remove, renew,
  reportSession, restore, seal, submitReport, subscribeRecords, timeRemaining, unseal } from '../lib/vault.mjs'
import { validVote } from '../server/db.mjs'
import { questions, report, reportQuestions } from '../lib/model.mjs'

function browser(t) {
  const local = new Map()
  const stats = []
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis,'window')
  Object.defineProperty(globalThis,'window',{configurable:true,value:{
    dispatchEvent: event => stats.push(event.type),
  }})
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable:true, value:{
      getItem: key => local.get(key) ?? null,
      setItem: (key, val) => local.set(key, String(val)),
      removeItem: key => local.delete(key),
    },
  })
  t.after(() => {
    if (previousWindow) Object.defineProperty(globalThis,'window',previousWindow)
    else delete globalThis.window
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  return {local,stats}
}

test('browser storage and anonymous aggregation use separate keys and payloads', async t => {
  const {local} = browser(t)
  const records = new Map()
  const requests = []
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    const { method, headers, body } = options
    requests.push({path, method, headers, body})
    if (path === '/api/contribute') {
      assert.ok(validVote(JSON.parse(body)))
      assert.equal(headers.Authorization, undefined)
      return Response.json({ counted:true })
    }
    assert.equal(path, '/api/record')
    const key = headers.Authorization
    assert.match(key, /^Bearer [a-f0-9]{64}$/)
    if (method === 'POST') {
      const created = new Date().toISOString()
      const data = JSON.parse(body)
      assert.deepEqual(Object.keys(data), ['payload','commitment'])
      records.set(key, {...data, created})
      return Response.json({created}, {status:201})
    }
    if (method === 'DELETE') {
      assert.equal(body,undefined)
      records.delete(key)
      return new Response(null,{status:204})
    }
    if (method === 'GET' && records.has(key)) return Response.json(records.get(key))
    return new Response(null, {status:404})
  })
  const answers = { correct:{ choice:0, note:'secret phrase' } }
  const first = await archive(answers, 'choice')
  const second = await archive(answers, 'choice')
  assert.notEqual(first.key, second.key)
  assert.notEqual(first.salt, second.salt)
  assert.equal(records.size, 2)
  assert.equal(getKeys().length, 2)
  assert.deepEqual(await restore(first.key), {answers, mode:'choice', version:2})
  // Existing v1 records keep both their access token and encryption format.
  const legacy = { answers:{route:{completed:true},setback:{note:'legacy'}}, mode:'essay', version:1 }
  const oldStore = records.get(requests[0].headers.Authorization)
  oldStore.payload = await seal(first.key,legacy)
  const restored = await restore(first.key)
  assert.deepEqual(restored,legacy)
  const oldRows = report(restored.answers,reportQuestions(restored.answers,restored.version))
  assert.equal(oldRows.find(q=>q.id==='route').status,'observed')
  assert.equal(oldRows.find(q=>q.id==='setback').status,'private')
  assert.ok(!oldRows.some(q=>q.id==='promise' || q.id==='repair'))
  await remove(first.key)
  assert.equal(records.size, 1)
  assert.equal(getKeys().length, 1)
  await assert.rejects(restore(first.key))
  assert.equal(requests.some(req => req.path === '/api/contribute'), false)
  await assert.rejects(contribute({correct:{note:'essay',essayOutcome:1}}),/没有可统计的选项/)
  await assert.rejects(contribute(legacy.answers),/没有可统计的选项/)
  await assert.rejects(contribute({repair:{choice:0}}),/没有可统计的选项/)
  // The browser marker and timestamp predate the current ballot schema.
  // A browser that contributed a legacy ballot cannot submit a second time.
  const marker = '0'.repeat(64)
  local.set('normal.v1.device',marker)
  local.set('normal.v1.voted',String(Date.now()))
  assert.deepEqual(await contribute(answers),{counted:false})
  assert.equal(requests.some(req => req.path === '/api/contribute'),false)
  local.set('normal.v1.voted',String(Date.now()-31*86400000))
  const setback = questions.find(q=>q.id==='setback').options.length-1
  await contribute({...answers,hobby:{choice:3},setback:{choice:setback},education:{note:'essay',essayOutcome:0}})
  assert.equal(requests.at(-1).path, '/api/contribute')
  assert.notEqual(local.get('normal.v1.device'),marker)
  const body = JSON.parse(requests.at(-1).body)
  assert.deepEqual(body,{browser:local.get('normal.v1.device'), picks:{correct:0,hobby:3,setback}})
  assert.deepEqual(await contribute({setback:{choice:2}}),{counted:false})
  assert.equal(requests.filter(req=>req.path==='/api/contribute').length,1)
  for (const secret of [first.key, second.key, first.salt, second.salt, answers.correct.note]) {
    assert.equal(JSON.stringify(requests).includes(secret), false)
  }
})

const sha256 = value => createHash('sha256').update(value).digest('hex')
const status = code => new Response(null,{status:code})
const deletion = outcome => new Response(null,{status:204,headers:{'X-Record-Deletion':outcome}})
const privateNote = 'sensitive note'
test('cloud countdown shows hours before expiry without rounding a partial day up to another day', () => {
  const now = Date.parse('2026-12-30T12:00:00Z')
  const later = minutes => timeRemaining(new Date(now+minutes*60000).toISOString(),now)
  assert.equal(later(30*1440),'剩余 30 天')
  assert.equal(later(29*1440+23*60),'剩余 29 天 23 小时')
  assert.equal(later(1441),'剩余 1 天')
  assert.equal(later(121),'剩余 2 小时 1 分钟')
  assert.equal(later(.1),'剩余 1 分钟')
  assert.equal(later(0),'已到期，待核实')
  assert.equal(timeRemaining(undefined,now),'')
})

test('management in a second window refreshes the first window and unsubscribes cleanly', t => {
  browser(t)
  const events = new EventTarget()
  window.addEventListener = events.addEventListener.bind(events)
  window.removeEventListener = events.removeEventListener.bind(events)
  let count = 0
  const off = subscribeRecords(()=>{count++})
  const send = key => events.dispatchEvent(Object.assign(new Event('storage'),{key}))
  send('other')
  assert.equal(count,0)
  send('normal.v1.keys')
  send(null)
  assert.equal(count,2)
  off()
  send('normal.v1.keys')
  assert.equal(count,2)
})
const sample = () => ({hobby:{choice:3},correct:{choice:0,note:privateNote}})
const meta = {
  created:'2025-01-01T00:00:00Z',expires:'2025-01-31T00:00:00Z',linked:false,
}
function fakeServer(t) {
  const {local,stats} = browser(t)
  const requests = []
  let next = []
  const queue = (...responses) => next.push(...responses)
  t.mock.method(globalThis,'fetch',async (path,{method,headers,body}) => {
    requests.push({path,method,headers,body:body && JSON.parse(body)})
    const response = next.shift()
    assert.ok(response,'unexpected '+method+' '+path)
    if (response instanceof Error) throw response
    if (typeof response === 'function') return response()
    return response instanceof Response ? response : Response.json(response)
  })
  t.after(() => assert.equal(next.length,0,'unused responses'))
  return {local,stats,requests,queue}
}

test('saving binds an immutable snapshot, then voting discloses the nonce only with consent',async t => {
  const {requests,queue,stats,local} = fakeServer(t)
  let record
  const answers = sample()
  queue(meta,() => {
    assert.ok(record,'save confirmation must precede voting')
    return Response.json({counted:true})
  })
  assert.deepEqual(await submitReport({
    answers,mode:'choice',save:true,vote:true,onSaved:saved => {record = saved},
  }),{counted:true})
  const [save,vote] = requests
  const auth = 'Bearer '+sha256('normal:access:v1:'+record.key)
  assert.equal(save.path,'/api/record')
  assert.equal(save.headers.Authorization,auth)
  assert.equal(vote.path,'/api/contribute')
  assert.equal(vote.headers.Authorization,auth)
  assert.match(record.salt,/^[a-f0-9]{64}$/)
  assert.deepEqual(Object.keys(save.body).sort(),['commitment','payload'])
  assert.equal(save.body.commitment,sha256(record.salt+':{"correct":0,"hobby":3}'))
  const picks = {correct:0,hobby:3}
  assert.deepEqual((await unseal(record.key,save.body.payload)).picks,picks)
  assert.deepEqual(vote.body,{browser:local.get('normal.v1.device'),picks,salt:record.salt})
  assert.equal(validVote(vote.body,true),true)
  assert.equal(validVote(vote.body,false),false)
  assert.equal(getKeys()[0].linked,true)
  assert.deepEqual(stats,['normal:stats'])
  assert.ok(!JSON.stringify(save).includes(record.salt))
  assert.ok(!local.get('normal.v1.keys').includes(record.salt))
  for (const secret of [record.key,privateNote]) assert.ok(!JSON.stringify(requests).includes(secret))
})

test('failed saves stop voting, failed votes retry the original browser and record',async t => {
  const {requests,queue,stats} = fakeServer(t)
  let record
  const form = {answers:sample(),mode:'choice',save:true,vote:true,onSaved:saved => {record = saved}}
  queue(status(503))
  await assert.rejects(submitReport(form),/暂时无法访问/)
  assert.equal(record,undefined)
  assert.equal(getKeys().length,0)
  assert.equal(requests.length,1)
  queue(meta,status(503))
  await assert.rejects(submitReport(form),/暂时无法提交/)
  assert.equal(getKeys()[0].key,record.key)
  assert.equal(contributed(),false)
  assert.deepEqual(stats,[])
  form.answers.correct.choice = 1
  queue({counted:true})
  await submitReport({...form,record})
  assert.deepEqual(requests[3],requests[2])
  assert.equal(requests[3].body.picks.correct,0)
  assert.equal(getKeys().length,1)
  assert.deepEqual(stats,['normal:stats'])
})

test('voting after saving still requires the record and never silently posts anonymously',async t => {
  const {requests,queue,stats} = fakeServer(t)
  const answers = sample()
  let record
  queue(meta)
  await submitReport({answers,mode:'choice',save:true,vote:false,onSaved:saved=>{record=saved}})
  assert.ok(!JSON.stringify(requests).includes(record.salt))
  const form = {answers,record,save:false,vote:true}
  queue(status(409),status(404))
  await assert.rejects(submitReport(form),/选项与保存/)
  assert.equal(getKeys().length,1)
  await assert.rejects(submitReport(form),MissingRecordError)
  assert.equal(getKeys().length,0)
  assert.equal(requests.length,3)
  for (const request of requests.slice(1)) {
    assert.equal(request.headers.Authorization,requests[0].headers.Authorization)
    assert.equal(request.body.salt,record.salt)
  }
  assert.deepEqual(stats,[])
  assert.equal(contributed(),false)
})

test('old local dates cannot erase remotely renewed records, even when temporarily offline',async t => {
  const {requests,queue,local} = fakeServer(t)
  const answers = sample()
  queue(meta)
  const {key} = await archive(answers,'choice')
  const {payload} = requests[0].body
  assert.deepEqual(getKeys(),[{key,...meta}])
  const updated = {...meta,expires:'2030-01-31T00:00:00Z',linked:true}
  const renewed = {...updated,expires:'2030-02-27T00:00:00Z'}
  queue(status(503),new Error('offline'),{...meta,expires:'bad'},updated,renewed)
  await assert.rejects(metadata(key))
  await assert.rejects(renew(key))
  await assert.rejects(metadata(key))
  assert.deepEqual(getKeys(),[{key,...meta}])
  assert.deepEqual(await metadata(key),updated)
  assert.deepEqual(getKeys(),[{key,...updated}])
  assert.equal(requests.at(-1).path,'/api/record?meta=1')
  assert.deepEqual(await renew(key),renewed)
  assert.deepEqual(getKeys(),[{key,...renewed}])
  assert.equal(requests.at(-1).method,'PATCH')
  assert.equal(requests.at(-1).body,undefined)
  assert.equal(requests.at(-1).headers.Authorization,requests[0].headers.Authorization)
  local.clear()
  queue({...renewed,payload},status(404))
  assert.deepEqual(await restore(' '+key.toUpperCase()+' '),{answers,mode:'choice',version:2})
  assert.deepEqual(getKeys(),[{key,...renewed}])
  await assert.rejects(metadata(key),MissingRecordError)
  assert.deepEqual(getKeys(),[])
})

test('deletion withdraws the original picks, retains the key on conflicts and never sends notes',async t => {
  const {requests,queue,stats} = fakeServer(t)
  queue(meta,{counted:true})
  const answers = sample()
  const record = await archive(answers,'choice')
  await contribute(answers,record)
  const {key} = record
  // The model may change after submission. DELETE must use the frozen picks,
  // never reclassify the raw answers or trust mutable browser state.
  const picks = {correct:1}
  const linked = {...meta,linked:true,payload:await seal(key,{answers,mode:'choice',version:2,picks})}
  queue({...linked,payload:'bad'},linked,status(409),linked,status(503),linked,status(200))
  await assert.rejects(remove(key),/无法解密/)
  assert.equal(requests.at(-1).method,'GET')
  await assert.rejects(remove(key),/未能核对/)
  await assert.rejects(remove(key),/暂时无法访问/)
  await assert.rejects(remove(key),/删除未确认/)
  assert.equal(getKeys()[0].key,key)
  assert.deepEqual(stats,['normal:stats'])
  queue(linked,deletion('withdrawn'))
  assert.equal(await remove(key),'withdrawn')
  assert.deepEqual(getKeys(),[])
  assert.equal(contributed(),true)
  assert.deepEqual(stats,['normal:stats','normal:stats'])
  for (const request of requests.filter(item=>item.method==='DELETE')) {
    assert.deepEqual(request.body,{picks})
    assert.equal(request.headers.Authorization,requests[0].headers.Authorization)
  }
  for (const secret of [key,privateNote]) assert.ok(!JSON.stringify(requests).includes(secret))
})

test('unlinked deletes omit picks and missing records still need DELETE acknowledgement',async t => {
  const {requests,queue,stats} = fakeServer(t)
  queue(meta)
  const {key} = await archive(sample(),'choice')
  queue({...meta,payload:requests[0].body.payload},new Error('lost response'),status(404),status(503))
  await assert.rejects(remove(key),/lost response/)
  await assert.rejects(remove(key),/暂时无法访问/)
  assert.deepEqual(stats,[])
  assert.equal(getKeys()[0].key,key)
  queue(status(404),deletion('absent'),status(404),status(204))
  assert.equal(await remove(key),'absent')
  assert.equal(await remove(key),undefined)
  assert.deepEqual(getKeys(),[])
  assert.equal(requests.filter(req=>req.method==='DELETE').length,4)
  assert.ok(requests.slice(1).every(req=>req.body===undefined))
})

test('notes alone produce no commitment and duplicate votes trigger no aggregate refresh',async t => {
  const {requests,queue,stats} = fakeServer(t)
  queue(meta,{counted:false})
  const record = await archive({correct:{note:privateNote}},'essay')
  assert.deepEqual(Object.keys(requests[0].body),['payload'])
  assert.equal(record.salt,undefined)
  assert.deepEqual(await contribute(sample()),{counted:false})
  assert.equal(requests[1].headers.Authorization,undefined)
  assert.deepEqual(Object.keys(requests[1].body).sort(),['browser','picks'])
  assert.deepEqual(stats,[])
})

test('deletion feedback follows the final acknowledgement, even when a linked record expired after GET',async t => {
  const {queue,requests} = fakeServer(t)
  queue(meta)
  const {key} = await archive(sample(),'choice')
  const linked = {...meta,linked:true,payload:requests[0].body.payload}
  queue(linked,deletion('absent'),meta,deletion('deleted'),meta,deletion('unexpected'))
  assert.equal(await remove(key),'absent')
  assert.equal(await remove(key),'deleted')
  assert.equal(await remove(key),undefined)
})

test('delayed metadata cannot replace a renewal or resurrect a deleted key',async t => {
  const {queue} = fakeServer(t)
  queue(meta)
  const {key} = await archive(sample(),'choice')
  const renewed = {...meta,expires:'2030-02-27T00:00:00Z'}
  for (const action of [renew,remove]) {
    const started = Promise.withResolvers()
    const delayed = Promise.withResolvers()
    const controller = new AbortController()
    queue(() => {
      started.resolve()
      return delayed.promise
    })
    const pending = metadata(key,controller.signal)
    await started.promise
    if (action === renew) {
      controller.abort()
      queue(renewed)
    } else queue(renewed,status(204))
    await action(key)
    delayed.resolve(Response.json(meta))
    await pending
    assert.deepEqual(getKeys(),action === renew ? [{key,...renewed}] : [])
  }
})

test('leaving history aborts a delayed import even if transport ignores cancellation',async t => {
  const {queue} = fakeServer(t)
  const key = 'c'.repeat(64)
  const payload = await seal(key,{answers:sample(),mode:'choice',version:2})
  const started = Promise.withResolvers()
  const delayed = Promise.withResolvers()
  queue(() => {
    started.resolve()
    return delayed.promise
  })
  const opening = new AbortController()
  let opened = false
  const pending = restore(key,opening.signal).then(() => {opened = true})
  await started.promise
  opening.abort()
  delayed.resolve(Response.json({...meta,payload}))
  await assert.rejects(pending,{name:'AbortError'})
  assert.equal(opened,false)
  assert.deepEqual(getKeys(),[])
})

test('a backup key imported without local storage can still open, renew and delete this session',async t => {
  const {local,queue,requests} = fakeServer(t)
  const key = 'd'.repeat(64)
  const data = {answers:sample(),mode:'choice',version:2}
  const payload = await seal(key,data)
  const renewed = {...meta,expires:'2030-03-01T00:00:00Z'}
  const denied = () => { throw new Error('storage blocked') }
  t.mock.method(localStorage,'getItem',denied)
  t.mock.method(localStorage,'setItem',denied)
  queue({...meta,payload},meta,renewed,{...renewed,payload},status(204))
  assert.deepEqual(await restore(key),data)
  assert.deepEqual(getKeys(),[{key,...meta,temporary:true}])
  await metadata(key)
  await renew(key)
  assert.deepEqual(getKeys(),[{key,...renewed,temporary:true}])
  await remove(key)
  assert.deepEqual(getKeys(),[])
  assert.equal(local.size,0)
  assert.equal(requests.at(-1).method,'DELETE')
  assert.ok(!JSON.stringify(requests).includes(key))
})

test('failed deletion of cached metadata cannot resurrect a withdrawn key',async t => {
  const {queue} = fakeServer(t)
  queue(meta)
  const {key} = await archive(sample(),'choice')
  t.mock.method(localStorage,'setItem',() => {throw new Error('full')})
  queue(meta,status(204))
  await remove(key)
  assert.deepEqual(getKeys(),[])
})

test('a round retains consent, in-flight state and results through navigation and answer edits',async t => {
  const {queue,requests} = fakeServer(t)
  const session = {}, answers = sample(), changed = sample()
  changed.correct.choice = 1
  const store = reportSession(session)
  store.select('vote',false)
  store.select('save',false)
  assert.deepEqual(reportSession(session).snapshot(),{save:false,vote:false,busy:false})
  await store.submit(answers,'choice')
  assert.equal(requests.length,0)
  store.select('save',true)
  const started = Promise.withResolvers()
  const delayed = Promise.withResolvers()
  queue(() => {
    started.resolve()
    return delayed.promise
  })
  const pending = store.submit(answers,'choice')
  await started.promise
  const remount = reportSession(session)
  assert.equal(remount.snapshot().busy,true)
  await remount.submit(answers,'choice')
  await remount.submit(changed,'choice')
  remount.select('vote',true)
  assert.equal(requests.length,1)
  let notified = false
  const unsubscribe = remount.subscribe(() => {notified = true})
  delayed.resolve(Response.json(meta))
  await pending
  unsubscribe()
  assert.ok(notified)
  assert.deepEqual(remount.snapshot(),{save:true,vote:false,busy:false})
  assert.equal(remount.read(answers).record.key,getKeys()[0].key)
  assert.equal(remount.read(changed).record,undefined)
  await remount.submit(answers,'choice')
  assert.equal(requests.length,1)
  queue(meta)
  await remount.submit(changed,'choice')
  assert.equal(requests.length,2)
  assert.notEqual(remount.read(answers).record.key,remount.read(changed).record.key)
  const newRound = reportSession({})
  assert.deepEqual(newRound.snapshot(),{save:true,vote:true,busy:false})
  assert.deepEqual(newRound.read(answers),{})
})

test('a saved receipt survives a failed vote, renewal updates it, deletion clears it',async t => {
  const {queue,requests,stats} = fakeServer(t)
  const session = {}, answers = sample()
  queue(meta,status(503))
  await reportSession(session).submit(answers,'choice')
  const store = reportSession(session)
  const {record,error} = store.read(answers)
  assert.match(error.message,/暂时无法提交/)
  queue({counted:true})
  await store.submit(answers,'choice')
  assert.deepEqual(requests[1],requests[2])
  assert.equal(store.read(answers).voted,'counted')
  assert.equal(store.read(answers).error,null)
  const renewed = {...meta,expires:'2030-03-01T00:00:00Z',linked:true}
  queue(renewed,{...renewed,payload:requests[0].body.payload},status(204))
  await renew(record.key)
  store.sync(answers)
  assert.equal(store.read(answers).record.expires,renewed.expires)
  assert.equal(store.read(answers).record.linked,true)
  await remove(record.key)
  store.sync(answers)
  assert.equal(store.read(answers).record,null)
  assert.equal(store.read(answers).voted,'previous')
  assert.deepEqual(stats,['normal:stats','normal:stats'])
})
