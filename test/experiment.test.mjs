import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { allIds, classify, currentJoint, jointIds, legacyIds, projection, publishedStats, summarize } from '../lib/experiment.mjs'
import { picked, fromPicks, sections } from '../lib/answers.mjs'
import { activeQuestions, questions, reportQuestions } from '../lib/model.mjs'
import { validVote } from '../server/db.mjs'
import { seal, unseal } from '../lib/vault.mjs'

const replacements = {solve:'improve',curiosity:'inquiry',decision:'judgment',coping:'regulate',open:'welcome'}
const oldCore = legacyIds.filter(id=>id!=='route').concat('promise')

test('site proportions and joint rate each have their own 50-answer threshold', () => {
  const [first, second] = allIds
  const rows = [
    { topic: 'sample', total: '53', positive: '53' },
    { topic: first, total: '49', positive: '40' },
    { topic: second, total: '50', positive: '37' },
    { topic: currentJoint, total: '49', positive: '0' },
    { topic: 'joint', total: '100', positive: '80' },
    { topic: 'joint:v2:earlier-conditions', total: '200', positive: '70' },
    { topic: 'joint:v2:' + [...allIds].sort().join(','), total: '60', positive: '4' },
    { topic: 'route', total: '100', positive: '80' },
    { topic: 'route', option_index:0, total:'100' },
  ]
  const stats = publishedStats(rows)
  assert.equal(stats.progress, 53)
  assert.deepEqual(stats.joint,{n:49,questionCount:17,ids:jointIds})
  assert.deepEqual(stats.choiceTotals,{})
  assert.deepEqual(stats.data, { [second]: { n: 50, yes: 37, rate: 0.74 } })
  assert.match(summarize(stats), /37\/50/)
  rows[3].total = '50'
  assert.deepEqual(publishedStats(rows).data.joint, { n:50, yes:0, rate:0 })
  assert.equal(summarize(publishedStats([])), '')
})

test('current and legacy ballots have distinct 17-question cores, with no reflection or follow-up', () => {
  const expected = oldCore.map(id=>replacements[id] ?? id)
  assert.equal(expected.length,17)
  assert.deepEqual([...jointIds].sort(),expected.sort())
  assert.deepEqual([...allIds].sort(),[...expected,'repair'].sort())
  assert.deepEqual(questions.map(q=>q.id).sort(),[...allIds].sort())
  assert.deepEqual(activeQuestions({}).map(q=>q.id).sort(),expected)
  assert.deepEqual(activeQuestions({promise:{choice:0}}).map(q=>q.id).sort(),[...allIds].sort())
  assert.equal(currentJoint, 'joint:v3:' + expected.join(','))
  const rates = Object.fromEntries(jointIds.map(id=>[id,1]))
  assert.equal(projection({...rates,repair:0,setback:0,route:0,solve:0}).probability,1)
  assert.equal(projection({...rates,improve:0}).probability,0)
  assert.equal(projection({...rates,promise:0}).probability,0)
  const browser = randomBytes(32).toString('hex')
  assert.equal(validVote({browser,answers:rates}),false)
  assert.equal(validVote({browser,picks:rates}),true)
  const old = Object.fromEntries(legacyIds.map(id=>[id,1]))
  assert.equal(validVote({browser,answers:old}),true)
  assert.equal(validVote({browser,picks:old}),false)
})

test('updated questions and both archived versions keep separate identities within the same sections', () => {
  for (const [old,current] of Object.entries(replacements)) {
    const sectionsFor = id => sections.filter(section=>section.ids.includes(id)).map(section=>section.slug)
    assert.equal(sectionsFor(current).length,1)
    assert.deepEqual(sectionsFor(old),sectionsFor(current))
    for (const version of [1,2,3]) {
      const ids = reportQuestions({},version).map(q=>q.id)
      assert.equal(ids.includes(old),version<3)
      assert.equal(ids.includes(current),version===3)
    }
    const browser = randomBytes(32).toString('hex')
    assert.deepEqual(picked({[old]:{choice:0},[current]:{choice:4}}),{[current]:4})
    assert.equal(validVote({browser,picks:{[old]:0,[current]:4}}),false)
    assert.equal(validVote({browser,picks:{[current]:4}}),true)
    assert.equal(validVote({browser,picks:{[current]:5}}),false)
  }
})

test('retired totals cannot publish new options, results or joint rates', () => {
  const oldJoint = 'joint:v2:' + [...oldCore].sort().join(',')
  const stats = publishedStats([
    { topic:'sample', total:'260' },
    { topic:'sample:v2', total:'200' },
    { topic:'sample:v3', total:'50' },
    ...Object.keys(replacements).flatMap(topic=>[
      { topic, total:'200', positive:'150' },
      { topic, option_index:0, total:'150' },
    ]),
    { topic:'improve', total:'49', positive:'48' },
    { topic:'improve', option_index:0, total:'48' },
    { topic:'improve', option_index:2, total:'1' },
    { topic:'improve', option_index:4, total:'1' },
    { topic:oldJoint, total:'200', positive:'100' },
    { topic:currentJoint, total:'49', positive:'10' },
  ])
  assert.equal(stats.progress,260)
  assert.equal(stats.versionProgress,250)
  assert.deepEqual(stats.choiceTotals,{improve:50})
  assert.deepEqual(stats.choices,{improve:{n:50,counts:[48,0,1,0,1]}})
  assert.deepEqual(stats.data,{})
  assert.equal(stats.joint.n,49)
})

test('option counts include unknown choices but never expose retired reflection totals or distributions', () => {
  const stats = publishedStats([
    { topic: 'hobby', total:'90', positive:'55' },
    { topic: 'hobby', option_index:0, total:'49' },
    { topic: 'correct', option_index:0, total:'39' },
    { topic: 'correct', option_index:3, total:'11' },
    { topic: 'correct', option_index:4, total:'1000' },
    { topic: 'setback', option_index:0, total:'50' },
    { topic: 'setback', option_index:4, total:'1000' },
    { topic: 'setback', total:'100', positive:'75' },
    { topic: 'retired', option_index:0, total:'60' },
  ])
  assert.deepEqual(stats.choiceTotals, {hobby:49, correct:50})
  assert.deepEqual(stats.choices, {
    correct:{n:50, counts:[39,0,0,11]},
  })
  assert.deepEqual(stats.data,{hobby:{n:90, yes:55, rate:55/90}})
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
  assert.equal(answers.promise, null)
  assert.equal(Object.hasOwn(answers,'route'), false)
  assert.equal(Object.hasOwn(answers,'setback'), false)
  assert.doesNotMatch(JSON.stringify(vote), /secret/)
  const legacy = Object.fromEntries(legacyIds.map(id => [id, answers[id] ?? null]))
  assert.ok(validVote({browser, answers:legacy}))
  assert.equal(validVote(vote),false)
  for (const invalid of [
    null, {}, {...vote, browser: []}, {...vote, browser:browser.slice(1)}, {...vote, note:'extra'},
    {browser, answers:classify({})}, {browser, answers:{ ...answers, hobby:'skip' }},
    {browser, answers:{ ...answers, extra:1 }}, { browser, answers:{ odds:1 } },
  ]) assert.equal(validVote(invalid), false)
})

test('new votes accept only selected, active options, never notes or labels', () => {
  const browser = randomBytes(32).toString('hex')
  const picks = picked({
    hobby:{choice:3}, correct:{note:'private',essayOutcome:1}, setback:{choice:0},
    route:{attempted:true}, promise:{choice:4}, repair:{choice:0}, solve:{choice:0},
  })
  assert.deepEqual(picks, {hobby:3,promise:4})
  assert.equal(validVote({browser,picks}),true)
  assert.deepEqual(picked(fromPicks(picks)), picks)
  const flags = classify(fromPicks(picks))
  assert.equal(flags.hobby,null)
  assert.ok(!Object.hasOwn(flags,'route'))
  assert.equal(flags.promise,null)
  assert.equal(flags.repair,null)
  assert.ok(!Object.hasOwn(flags,'setback'))
  for (const picks of [{correct:3},{promise:0,repair:1},{improve:4}])
    assert.ok(validVote({browser,picks}))
  for (const picks of [null, [], {}, {repair:0}, {promise:4,repair:1}, {correct:1.1},
    {unknown:0},{correct:-1},{correct:'0'},{correct:0,note:'x'},{correct:null},
    {solve:0},{solve:1,improve:0},{improve:5},
    {correct:{choice:0}},{route:0},{promise:5},{promise:0,repair:5},{setback:0},{correct:0,setback:4}])
    assert.equal(validVote({browser,picks}),false)
  assert.equal(validVote({browser,picks,answers:flags}),false)
})

test('hidden follow-ups and retired answers never supply a result', () => {
  for (const promise of [undefined,{choice:4}]) {
    const stale = {promise, repair:{choice:0}, route:{completed:true}, setback:{choice:1},solve:{choice:1}}
    const results = classify(stale)
    assert.equal(results.promise,null)
    assert.equal(results.repair,null)
    assert.ok(!Object.hasOwn(results,'route'))
    assert.ok(!Object.hasOwn(results,'solve'))
    assert.equal(results.improve,null)
    assert.ok(!Object.hasOwn(results,'setback'))
    assert.deepEqual(picked(stale),promise ? {promise:4} : {})
  }
  for (const promise of [0,1,2,3]) {
    for (const [repair,outcome] of [1,1,0,null,null].entries()) {
      const picks = {promise,repair}
      const answers = fromPicks(picks)
      assert.deepEqual(picked(answers),picks)
      assert.equal(classify(answers).repair,outcome)
    }
  }
})

test('course participation and independent improvements include both ways to qualify, a new factor needs verification', () => {
  for (const [id, expected] of Object.entries({
    education: [1, 1, 0, null],
    improve: [1, 1, 0, null, null],
    blindspot: [1, 0, 0, null],
  })) {
    assert.deepEqual(expected.map((_,choice) => classify({ [id]:{choice} })[id]), expected)
    for (const essayOutcome of [0, 1, null]) {
      const flags = classify({ [id]: {note:'private example', essayOutcome} })
      assert.equal(flags[id], essayOutcome)
      assert.deepEqual(picked({ [id]:{note:'private example', essayOutcome} }),{})
    }
  }
})

test('legacy essays at the old textarea limit fit a single encrypted record, including three-byte characters and emoji', async () => {
  const key = randomBytes(32).toString('hex')
  // HTML maxlength counts UTF-16 code units. Every ordinary BMP character uses <=3 UTF-8 bytes.
  for (const note of ['言'.repeat(300), '📫'.repeat(150), ('"\\\n').repeat(100)]) {
    assert.equal(note.length, 300)
    const answers = Object.fromEntries(reportQuestions({},1).map(q => [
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
