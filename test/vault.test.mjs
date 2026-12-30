import { test } from 'node:test'
import assert from 'node:assert/strict'
import { archive, contribute, getKeys, remove, restore } from '../lib/vault.mjs'
import { validVote } from '../server/db.mjs'

test('browser storage and anonymous aggregation use separate keys and payloads', async t => {
  const local = new Map()
  const records = new Map()
  const requests = []
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable:true, value:{
      getItem: key => local.get(key) ?? null,
      setItem: (key, val) => local.set(key, String(val)),
      removeItem: key => local.delete(key),
    },
  })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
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
      assert.deepEqual(Object.keys(data), ['payload'])
      records.set(key, {...data, created})
      return Response.json({created}, {status:201})
    }
    if (method === 'DELETE') {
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
  assert.equal(records.size, 2)
  assert.equal(getKeys().length, 2)
  assert.deepEqual((await restore(first.key)).answers, answers)
  await remove(first.key)
  assert.equal(records.size, 1)
  assert.equal(getKeys().length, 1)
  await assert.rejects(restore(first.key))
  assert.equal(requests.some(req => req.path === '/api/contribute'), false)
  await contribute(answers)
  assert.equal(requests.at(-1).path, '/api/contribute')
  for (const secret of [first.key, second.key, answers.correct.note]) {
    assert.equal(JSON.stringify(requests).includes(secret), false)
  }
})
