import assert from 'node:assert/strict'
import test from 'node:test'
import { activeQuestions, questions } from './model.mjs'
import { changeAnswer, picked } from './answers.mjs'
import { distributionFor, makeReport } from './report.mjs'
import { publishedStats, jointIds } from './experiment.mjs'
import { references } from './references.mjs'

const byId = (model,id) => model.rows.find(row => row.id === id)
const choice = index => ({choice:index})
const question = id => questions.find(q => q.id === id)
const selected = model => model.rows.filter(r=>r.checked).map(r=>r.id).sort()
const included = model => model.included.map(r=>r.id).sort()

test('all answers are checked, including wrong, unknown, unscored and follow-up choices', () => {
  const answers = {odds:choice(2),hobby:choice(3),setback:choice(0),promise:choice(0),repair:choice(4)}
  const model = makeReport({answers})
  assert.deepEqual(selected(model), Object.keys(answers).sort())
  assert.equal(model.answered,5)
  assert.equal(model.checked,5)
  assert.equal(byId(model,'education').checked,false)
  assert.equal(byId(model,'odds').item.status,'discuss')
  assert.equal(byId(model,'odds').available,true)
  for (const id of ['hobby','setback','repair','education']) assert.equal(byId(model,id).available,false)
  assert.equal(model.rows.length,activeQuestions(answers).length)
  assert.equal(new Set(model.rows.map(row=>row.id)).size,model.rows.length)
  assert.equal(model.estimate,null)
})

test('a changed branch forgets the hidden follow-up, unchanged answers keep their receipt', () => {
  const answers = {promise:choice(1),repair:choice(0),odds:choice(1)}
  assert.equal(changeAnswer(answers,'promise',1),answers)
  assert.equal(changeAnswer(answers,'curiosity',null),answers)
  const edited = changeAnswer(answers,'odds',2)
  assert.equal(changeAnswer(edited,'odds',1,answers),answers)
  const temporarilyHidden = changeAnswer(answers,'promise',4,answers)
  assert.equal(changeAnswer(temporarilyHidden,'promise',1,answers),answers)
  assert.equal(edited.repair,answers.repair)
  for (const skipped of [4,null]) {
    const updated = changeAnswer(answers,'promise',skipped)
    assert.equal(updated.repair,undefined)
    assert.equal(byId(makeReport({answers:updated}),'repair'),undefined)
    assert.equal(picked(updated).repair,undefined)
    const shown = changeAnswer(updated,'promise',0)
    assert.equal(byId(makeReport({answers:shown}),'repair').checked,false)
  }
  assert.deepEqual(answers.repair,choice(0))
})

test('skipping a previously customized question removes it from both counts and the product', () => {
  const answers = {hobby:choice(1),education:choice(0)}
  const changes = {hobby:{checked:true,rate:.21,draft:'21'}}
  assert.equal(makeReport({answers,changes}).checked,2)
  const updated = changeAnswer(answers,'hobby',null)
  const model = makeReport({answers:updated,changes})
  assert.equal(model.checked,1)
  assert.equal(model.answered,1)
  assert.deepEqual(selected(model),['education'])
  assert.deepEqual(included(model),['education'])
  assert.equal(model.estimate.probability,references.education.rate)
})

test('history preserves old essays, notes and the original task without option comparisons', () => {
  const answers = {route:{completed:true},setback:{note:'test'},correct:{choice:1,note:'old',essayOutcome:1}}
  const model = makeReport({answers,version:1,stats:{choices:{correct:{n:60,counts:[15,15,15,15]}}}})
  assert.deepEqual(selected(model),['correct','route','setback'])
  assert.equal(byId(model,'promise'),undefined)
  assert.equal(byId(model,'repair'),undefined)
  assert.equal(byId(model,'setback').item.status,'private')
  assert.equal(byId(model,'route').item.status,'observed')
  assert.equal(byId(model,'correct').label,'简答 · 符合')
  assert.equal(model.comparableAnswers,0)
  assert.equal(model.comparable,0)
  assert.equal(model.estimate,null)
})

test('option denominators include unknowns while criterion denominators count only known outcomes', () => {
  const rows = [
    {topic:'correct',total:70,positive:42},
    {topic:'correct',option_index:0,total:30},
    {topic:'correct',option_index:3,total:19},
  ]
  const answers = {correct:choice(0)}
  const before = makeReport({answers,stats:publishedStats(rows)})
  assert.equal(byId(before,'correct').n,49)
  assert.equal(byId(before,'correct').match,null)
  assert.equal(before.estimate.probability,42/70)
  rows[2].total++
  rows[1].total--
  rows.push({topic:'correct',option_index:1,total:1})
  const stats = publishedStats(rows)
  const current = makeReport({answers,stats})
  assert.deepEqual(byId(current,'correct').match,{count:29,n:50,rate:29/50})
  assert.equal(current.comparable,1)
  assert.equal(current.estimate.probability,42/70)
  const unknown = makeReport({answers:{correct:choice(3)},stats})
  assert.deepEqual(byId(unknown,'correct').match,{count:20,n:50,rate:20/50})
  assert.equal(unknown.estimate,null)
})

test('unpublished, incomplete or inconsistent distributions stay hidden', () => {
  const q = question('correct')
  const data = counts => distributionFor(q,{choices:{correct:{n:50,counts}}})
  assert.equal(distributionFor(q,{choices:{correct:{n:49,counts:[0,0,0,49]}}}),null)
  for (const counts of [[50],[0,0,0,49],[51,-1,0,0],[1.5,48.5,0,0],[50,0,0,'0'],null])
    assert.equal(data(counts),null)
  assert.deepEqual(data([50,0,0,0]),{n:50,counts:[50,0,0,0]})
  for (const sample of [{n:49,yes:49},{n:50,yes:51},{n:50,yes:-1},{n:50,rate:.5}]) {
    const model = makeReport({answers:{promise:choice(0)},stats:{data:{promise:sample}}})
    assert.equal(model.estimate,null)
  }
})

test('no rate means no estimate, zero and 100 percent are valid, follow-ups never multiply the same event', () => {
  const answers = {promise:choice(0),repair:choice(0),setback:choice(0)}
  const model = makeReport({answers})
  assert.equal(model.estimate,null)
  assert.equal(byId(model,'promise').rate,undefined)
  for (const rate of [0,1,.23]) {
    const changes = {promise:{rate},repair:{rate:.2},setback:{rate:.7}}
    const changed = makeReport({answers,changes})
    assert.deepEqual(included(changed),['promise'])
    assert.equal(changed.estimate.probability,rate)
    assert.equal(byId(changed,'promise').source,'我的假设')
  }
  for (const rate of [NaN,-1,1.1,'0',null])
    assert.equal(makeReport({answers,changes:{promise:{rate}}}).estimate,null)
})

test('three demonstration rates, explicit proxy consent and a reset are independent of personal selections', () => {
  const defaults = ['coping','curiosity','education']
  const lab = makeReport()
  assert.deepEqual(selected(lab),defaults)
  assert.deepEqual(included(lab),defaults)
  assert.equal(lab.rows.length,jointIds.length)
  assert.equal(Math.round(lab.estimate.expected),3812)
  const answers = {correct:choice(0),curiosity:choice(0)}
  const before = makeReport({answers})
  assert.deepEqual(selected(before),['correct','curiosity'])
  assert.deepEqual(included(before),['curiosity'])
  const changes = {correct:{useReference:true},curiosity:{checked:false}}
  const custom = makeReport({answers,changes})
  assert.deepEqual(included(custom),['correct'])
  assert.equal(custom.estimate.probability,references.correct.rate)
  const site = {data:{correct:{n:50,yes:10,rate:.2}}}
  assert.equal(makeReport({answers,stats:site,changes}).estimate.probability,.2)
  assert.equal(makeReport({answers,stats:site,changes:{...changes,correct:{rate:.3}}}).estimate.probability,.3)
  assert.deepEqual(makeReport({answers,changes:{}}),before)
})
