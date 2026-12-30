import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { allIds, classify, projection, publishedStats, summarize } from '../lib/experiment.mjs'
import { questions } from '../lib/model.mjs'
import { validVote } from '../server/db.mjs'
import { seal, unseal } from '../lib/vault.mjs'

test('site proportions and joint rate each have their own 50-answer threshold', () => {
  const [first, second] = allIds
  const rows = [
    { topic: 'sample', total: '53', positive: '53' },
    { topic: first, total: '49', positive: '40' },
    { topic: second, total: '50', positive: '37' },
    { topic: 'joint', total: '49', positive: '0' },
  ]
  const stats = publishedStats(rows)
  assert.equal(stats.progress, 53)
  assert.deepEqual(stats.data, { [second]: { n: 50, yes: 37, rate: 0.74 } })
  assert.match(summarize(stats), /37\/50/)
  rows[3].total = '50'
  assert.deepEqual(publishedStats(rows).data.joint, { n:50, yes:0, rate:0 })
  assert.equal(summarize(publishedStats([])), '')
})

test('independence model keeps intermediate precision and models only selected conditions', () => {
  const rates = { a: 0.15, b: 0.5, c: 0.25 }
  assert.deepEqual(projection(rates, ['a','c']).steps.map(row => row.expected), [1500, 375])
  assert.equal(projection(rates, ['a','b','c']).expected, 187.5)
  assert.equal(projection({ ...rates, c:0 }, ['a','c']).expected, 0)
  for (const value of [-0.1,1.1,NaN,undefined,null]) assert.throws(() => projection({ a:value }, ['a']), RangeError)
})

test('votes have a fixed format and exclude notes, unknowns, and empty ballots', () => {
  const browser = randomBytes(32).toString('hex')
  const answers = classify({
    correct: {choice:0, note:'secret'},
    hobby: {choice:3},
    odds: {choice:0},
    setback: {note:'secret'},
  })
  const vote = { browser, answers }
  assert.equal(answers.correct, 1)
  assert.equal(answers.hobby, null)
  assert.equal(answers.odds, 0)
  assert.equal(answers.route, null)
  assert.equal(Object.hasOwn(answers,'setback'), false)
  assert.doesNotMatch(JSON.stringify(vote), /secret/)
  assert.ok(validVote(vote))
  for (const invalid of [
    null, {}, {...vote, browser: []}, {...vote, browser:browser.slice(1)}, {...vote, note:'extra'},
    {browser, answers:classify({})}, {browser, answers:{ ...answers, hobby:'skip' }},
    {browser, answers:{ ...answers, extra:1 }}, { browser, answers:{ odds:1 } },
  ]) assert.equal(validVote(invalid), false)
})

test('course participation and helping others include both ways to qualify, a new factor needs verification', () => {
  for (const [id, expected] of Object.entries({
    education: [1, 1, 0, null],
    solve: [1, 1, 0, null],
    blindspot: [1, 0, 0, null],
  })) {
    assert.deepEqual([0,1,2,3].map(choice => classify({ [id]:{choice} })[id]), expected)
    for (const essayOutcome of [0, 1, null]) {
      const flags = classify({ [id]: {note:'private example', essayOutcome} })
      assert.equal(flags[id], essayOutcome)
      assert.equal(validVote({browser:randomBytes(32).toString('hex'), answers:flags}), essayOutcome !== null)
    }
  }
})

test('every essay at the textarea limit fits a single encrypted record, including three-byte characters and emoji', async () => {
  const key = randomBytes(32).toString('hex')
  // HTML maxlength counts UTF-16 code units. Every ordinary BMP character uses <=3 UTF-8 bytes.
  for (const note of ['言'.repeat(300), '📫'.repeat(150), ('"\\\n').repeat(100)]) {
    assert.equal(note.length, 300)
    const answers = Object.fromEntries(questions.map(q => [
      q.id, q.type === 'math' ? {choice:1} : q.type === 'route' ? {completed:true, attempted:true} :
        q.type === 'reflection' ? {note} : {note, essayOutcome:null},
    ]))
    const report = { answers, mode:'essay', version:1 }
    const payload = await seal(key, report)
    assert.ok(Buffer.byteLength(payload, 'base64') <= 16384)
    assert.deepEqual(await unseal(key, payload), report)
  }
  // An excessive number of JSON control escapes cannot fit. Fail before upload without truncating.
  await assert.rejects(seal(key, {note:'\u0001'.repeat(4500)}), /记录过长/)
})

test('a sealed report round-trips with its own key only, detects changes and enforces the payload cap', async () => {
  const key = randomBytes(32).toString('hex')
  const report = {mode:'essay', answers:{correct:{note:'一件小事', essayOutcome:1}}}
  const payload = await seal(key, report)
  assert.notEqual(payload, await seal(key, report))
  assert.deepEqual(await unseal(key,payload), report)
  await assert.rejects(unseal(randomBytes(32).toString('hex'),payload))
  const changed = Buffer.from(payload,'base64')
  changed[changed.length - 1] ^= 1
  await assert.rejects(unseal(key,changed.toString('base64')))
  await assert.rejects(seal(key,{ note:'x'.repeat(16384) }))
})
