import assert from 'node:assert/strict'
import test from 'node:test'
import { activeQuestions, questions } from './model.mjs'
import { changeAnswer, picked } from './answers.mjs'
import { distributionFor, makeReport, settingsAfterEdit } from './report.mjs'
import { publishedStats, jointIds } from './experiment.mjs'

const byId = (model,id) => model.rows.find(row => row.id === id)
const choice = index => ({choice:index})
const question = id => questions.find(q => q.id === id)
const selected = model => model.rows.filter(r=>r.checked).map(r=>r.id).sort()
const included = model => model.included.map(r=>r.id).sort()

test('personal reports check all active answers, including wrong, unknown and follow-up choices', () => {
  const answers = {odds:choice(2),hobby:choice(3),promise:choice(0),repair:choice(4)}
  const model = makeReport({answers})
  assert.deepEqual(selected(model), Object.keys(answers).sort())
  assert.equal(model.answered,4)
  assert.equal(model.checked,4)
  assert.equal(byId(model,'setback'),undefined)
  assert.equal(byId(model,'education').checked,false)
  assert.equal(byId(model,'odds').item.status,'discuss')
  assert.equal(byId(model,'odds').available,true)
  assert.equal(byId(model,'hobby').item.status,'unknown')
  assert.equal(byId(model,'hobby').available,true)
  for (const id of ['repair','education']) assert.equal(byId(model,id).available,false)
  assert.equal(model.rows.length,activeQuestions(answers).length)
  assert.equal(new Set(model.rows.map(row=>row.id)).size,model.rows.length)
  assert.equal(model.estimate,null)
})

test('clearing personal defaults leaves answers intact and individual checks can override it', () => {
  const answers = {inquiry:choice(1),regulate:choice(0),education:choice(0),promise:choice(0),repair:choice(0)}
  const stats = {choices:{...site.choices,inquiry:{n:50,counts:[10,25,5,5,5]},regulate:{n:50,counts:[15,10,10,10,5]}}}
  const before = makeReport({answers,stats})
  assert.deepEqual(included(before),['education','inquiry','regulate'])
  assert.equal(Math.round(before.estimate.expected),150)
  const cleared = makeReport({answers,stats,changes:{cleared:true}})
  assert.equal(cleared.checked,0)
  assert.equal(cleared.answered,before.answered)
  assert.equal(cleared.estimate,null)
  const changes = {cleared:true,inquiry:{checked:true},repair:{checked:true},hobby:{checked:true},regulate:{rate:.3}}
  const custom = makeReport({answers,stats,changes})
  assert.deepEqual(selected(custom),['inquiry','repair'])
  assert.deepEqual(included(custom),['inquiry'])
  assert.equal(custom.estimate.probability,.5)
  assert.deepEqual(makeReport({answers,stats,changes:{cleared:false}}),before)
})

test('a changed branch forgets the hidden follow-up, unchanged answers keep their receipt', () => {
  const answers = {promise:choice(1),repair:choice(0),odds:choice(1)}
  assert.equal(changeAnswer(answers,'promise',1),answers)
  assert.equal(changeAnswer(answers,'inquiry',null),answers)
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
  const model = makeReport({answers:updated,changes,stats:site})
  assert.equal(model.checked,1)
  assert.equal(model.answered,1)
  assert.deepEqual(selected(model),['education'])
  assert.deepEqual(included(model),['education'])
  assert.equal(model.estimate.probability,6/60)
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

test('only a v2 archive shows the original reflection and never compares it with a cached distribution', () => {
  const answers = {setback:choice(2),promise:choice(0),repair:choice(1)}
  const stats = {
    choices:{setback:{n:60,counts:[10,10,20,10,10]}},choiceTotals:{setback:60},
    data:{setback:{n:60,yes:20}},
  }
  const model = makeReport({answers,version:2,stats})
  const row = byId(model,'setback')
  assert.equal(row.q.title,'上次有件小事没做成，后来呢？')
  assert.equal(row.label,'想了想，决定不再做了')
  assert.equal(row.item.status,'unscored')
  assert.equal(row.selected,2)
  assert.equal(row.checked,true)
  assert.equal(row.available,false)
  assert.equal(row.comparable,false)
  assert.equal(distributionFor(row.q,stats),null)
  assert.equal(row.match,null)
  assert.equal(row.sample,null)
  assert.equal(row.n,0)
  assert.equal(model.estimate,null)
  assert.equal(model.comparableAnswers,2)
  for (const current of [makeReport({answers,stats}),makeReport({answers,version:3,stats}),makeReport({stats})])
    assert.equal(byId(current,'setback'),undefined)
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
  assert.equal(before.estimate,null)
  rows[2].total++
  rows[1].total--
  rows.push({topic:'correct',option_index:1,total:1})
  const stats = publishedStats(rows)
  const current = makeReport({answers,stats})
  assert.deepEqual(byId(current,'correct').match,{count:29,n:50,rate:29/50})
  assert.equal(current.comparable,1)
  assert.equal(stats.data.correct.rate,42/70)
  assert.equal(current.estimate.probability,29/50)
  const unknown = makeReport({answers:{correct:choice(3)},stats})
  assert.deepEqual(byId(unknown,'correct').match,{count:20,n:50,rate:20/50})
  assert.equal(unknown.estimate.probability,20/50)
  assert.equal(byId(unknown,'correct').item.status,'unknown')
})

test('unpublished, incomplete or inconsistent distributions stay hidden', () => {
  const q = question('correct')
  const data = counts => distributionFor(q,{choices:{correct:{n:50,counts}}})
  assert.equal(distributionFor(q,{choices:{correct:{n:49,counts:[0,0,0,49]}}}),null)
  for (const counts of [[50],[0,0,0,49],[51,-1,0,0],[1.5,48.5,0,0],[50,0,0,'0'],null])
    assert.equal(data(counts),null)
  assert.deepEqual(data([50,0,0,0]),{n:50,counts:[50,0,0,0]})
  const sparse = [50,0,0,0]
  delete sparse[1]
  assert.equal(data(sparse),null)
  Object.setPrototypeOf(sparse,[0,0,0,0])
  assert.equal(data(sparse),null)
  const stats = {choices:{correct:{n:50,counts:sparse}}}
  assert.equal(makeReport({answers:{correct:choice(0)},stats}).estimate,null)
  assert.equal(makeReport({stats,changes:{correct:{options:[1]}}}).estimate,null)
  for (const sample of [{n:49,yes:49},{n:50,yes:51},{n:50,yes:-1},{n:50,rate:.5}]) {
    const model = makeReport({answers:{promise:choice(0)},stats:{data:{promise:sample}}})
    assert.equal(model.estimate,null)
  }
})

test('an answer edit invalidates its own rate and draft before using the new selection',()=>{
  const original = {correct:choice(0),education:choice(1)}
  const settings = Object.freeze({
    cleared:true,
    correct:Object.freeze({checked:true,rate:.6,draft:'60'}),
    education:Object.freeze({checked:true,rate:.2,draft:'20'}),
  })
  const next = changeAnswer(original,'correct',1,original)
  const updated = settingsAfterEdit(settings,original,next)
  assert.deepEqual(updated,{cleared:true,correct:{checked:true},education:settings.education})
  assert.equal(updated.education,settings.education)
  assert.equal(settings.correct.rate,.6)
  const current = makeReport({answers:next,stats:site,changes:updated})
  assert.equal(current.estimate.probability,.15*.2)
  assert.equal(byId(current,'correct').source,'本站同选')
  const offline = makeReport({answers:next,stats:false,changes:updated})
  assert.deepEqual(included(offline),['education'])
  assert.equal(offline.estimate.probability,.2)
  // Cancel, or change back before committing, preserves the exact settings.
  assert.equal(settingsAfterEdit(settings,original,original),settings)
  assert.equal(settingsAfterEdit(settings,original,structuredClone(original)),settings)
  assert.equal(settingsAfterEdit(settings,original,changeAnswer(next,'correct',0,original)),settings)
})

test('skips cannot resurrect an override on re-answer, even across multiple question edits',()=>{
  const first = {correct:choice(0),education:choice(1),promise:choice(0),repair:choice(1)}
  const skipped = changeAnswer(first,'correct',null)
  const next = changeAnswer(changeAnswer(skipped,'education',3),'promise',4)
  const original = {
    correct:{rate:0,draft:'0'},education:{rate:null,draft:'101',checked:false},
    promise:{rate:1,checked:true},cleared:false,
  }
  const changes = settingsAfterEdit(original,first,next)
  assert.deepEqual(changes,{cleared:false,education:{checked:false},promise:{checked:true}})
  assert.equal(next.repair,undefined)
  const restored = changeAnswer(next,'correct',0)
  const final = settingsAfterEdit(changes,next,restored)
  assert.equal(final,changes)
  const model = makeReport({answers:restored,changes:final,stats:site})
  assert.deepEqual(included(model),['correct'])
  assert.equal(model.estimate.probability,.05)
  assert.equal(byId(model,'education').checked,false)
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

test('personal estimates use an explicit assumption or the exact selected option, never a proxy or criterion rate', () => {
  const answers = {correct:choice(0),inquiry:choice(0)}
  const before = makeReport({answers})
  assert.deepEqual(selected(before),['correct','inquiry'])
  assert.deepEqual(included(before),[])
  const changes = {correct:{useReference:true},inquiry:{checked:false}}
  const custom = makeReport({answers,changes,stats:{data:site.data}})
  assert.deepEqual(included(custom),[])
  assert.equal(custom.estimate,null)
  const measured = makeReport({answers,stats:site,changes})
  assert.equal(measured.estimate.probability,.05)
  assert.equal(byId(measured,'correct').source,'本站同选')
  assert.equal(makeReport({answers,stats:site,changes:{...changes,correct:{rate:.3}}}).estimate.probability,.3)
  assert.deepEqual(makeReport({answers,changes:{}}),before)
})

const site = {
  data:{correct:{n:80,yes:72,rate:.9},education:{n:60,yes:60,rate:1}},
  choices:{correct:{n:100,counts:[5,15,30,50]},education:{n:60,counts:[6,12,42,0]}},
}
const labWith = (correct,stats=site) => makeReport({stats,changes:{correct}})

test('the standalone experiment enables all main questions without preset answers or rates', () => {
  for (const stats of [undefined,false,site]) {
    const model = makeReport({stats})
    assert.deepEqual(model.groups.map(g=>g.slug),['learning','work','reasoning','social','coping'])
    assert.deepEqual(model.rows.map(r=>r.id).sort(),[...jointIds].sort())
    assert.equal(model.checked,jointIds.length)
    assert.equal(model.estimate,null)
    for (const row of model.rows) {
      assert.deepEqual(row.options,[])
      assert.equal(row.sample,undefined)
      assert.equal(row.rate,undefined)
      assert.equal(row.included,false)
    }
  }
  const checked = makeReport({stats:site,changes:{cleared:true,correct:{checked:true}}})
  assert.deepEqual(selected(checked),['correct'])
  assert.equal(checked.estimate,null)
  assert.deepEqual(byId(checked,'correct').options,[])
})

test('the lab adds unique chosen option counts including unknowns, then multiplies across questions', () => {
  const options = Object.freeze([3,1,1,3,-1,4,1.2,'0',undefined,null,false])
  const model = makeReport({stats:site,changes:{
    correct:{options}, education:{options:[2]}, repair:{checked:true,rate:.5},setback:{rate:.2},
  }})
  const row = byId(model,'correct')
  assert.deepEqual(row.options,[3,1])
  assert.deepEqual(row.sample,{n:100,yes:65,rate:.65})
  assert.equal(row.source,'本站选项占比')
  assert.equal(row.n,100)
  assert.equal(row.selected,null)
  assert.equal(row.match,null)
  assert.deepEqual(selected(model),[...jointIds].sort())
  assert.deepEqual(included(model),['correct','education'])
  assert.equal(model.estimate.probability,.65*(42/60))
  assert.equal(labWith({options:[0,1,2,3]}).estimate.probability,1)
  assert.equal(makeReport({stats:site,changes:{education:{options:[3]}}}).estimate.probability,0)
  const off = labWith({checked:false,options:[3]})
  assert.equal(off.estimate,null)
  assert.equal(byId(off,'correct').sample.yes,50)
  assert.deepEqual(selected(off),jointIds.filter(id=>id!=='correct').sort())
  for (const bad of [[],[-1,4,'1'],null,0,'1',{}]) {
    const empty = labWith({options:bad})
    assert.deepEqual(byId(empty,'correct').options,[])
    assert.equal(empty.estimate,null)
  }
})

test('lab rates use explicit assumptions then selected options, ignoring legacy research switches', () => {
  const options = [1,2]
  const borrowed = byId(labWith({options,useReference:true}),'correct')
  assert.equal(borrowed.rate,.45)
  assert.equal(borrowed.source,'本站选项占比')
  assert.deepEqual(borrowed.sample,{n:100,yes:45,rate:.45})
  for (const rate of [0,.37,1]) {
    const model = labWith({options,useReference:true,rate})
    assert.equal(model.estimate.probability,rate)
    assert.equal(byId(model,'correct').source,'我的假设')
  }
  const observed = labWith({options,useReference:false,rate:null})
  assert.equal(observed.estimate.probability,.45)
  assert.equal(labWith({options,checked:false,useReference:true,rate:.1}).estimate,null)
  for (const rate of [-.2,1.01,NaN,Infinity,'0']) assert.equal(labWith({rate}).estimate,null)
})

test('the lab waits for a valid distribution of 50 even when the criterion is already published', () => {
  const options = [1,3]
  for (const correct of [undefined,{n:49,counts:[0,49,0,0]},{n:50,counts:[0,49,0,0]}]) {
    const stats = {data:site.data,choices:{correct},choiceTotals:{correct:49}}
    const model = labWith({options},stats)
    assert.equal(model.checked,jointIds.length)
    assert.equal(model.estimate,null)
    assert.equal(byId(model,'correct').sample,undefined)
    assert.equal(byId(model,'correct').n,49)
    assert.equal(labWith({rate:.25},stats).estimate.probability,.25)
    assert.equal(labWith({useReference:true},stats).estimate,null)
  }
  const published = labWith({options},{choices:{correct:{n:50,counts:[0,5,20,25]}}})
  assert.deepEqual(byId(published,'correct').sample,{n:50,yes:30,rate:.6})
  assert.equal(published.estimate.probability,.6)
})

test('a single reset restores the chosen option rate and leaves other assumptions untouched',()=>{
  const base = {correct:{rate:.9,draft:'90'},education:{rate:.25,draft:'25'}}
  for (const personal of [false,true]) {
    const answers = personal ? {correct:choice(1),education:choice(2)} : undefined
    const changes = personal ? base : {
      correct:{...base.correct,options:[1]},education:{...base.education,options:[2]},
    }
    const compute = (state,stats=site)=>makeReport({answers,stats,changes:state})
    assert.equal(compute(changes).estimate.probability,.9*.25)
    const reset = {...changes,correct:{...changes.correct,rate:null,draft:null}}
    const original = structuredClone(reset)
    const model = compute(reset)
    assert.equal(model.estimate.probability,.15*.25)
    assert.equal(byId(model,'correct').specified,false)
    assert.equal(byId(model,'correct').source,personal?'本站同选':'本站选项占比')
    assert.equal(byId(model,'education').source,'我的假设')
    const unavailable = compute(reset,false)
    assert.deepEqual(included(unavailable),['education'])
    assert.equal(unavailable.estimate.probability,.25)
    assert.equal(byId(unavailable,'correct').source,'暂无比例')
    const off = compute({...reset,correct:{...reset.correct,checked:false}})
    assert.deepEqual(included(off),['education'])
    assert.equal(byId(off,'correct').rate,.15)
    assert.deepEqual(reset,original)
    assert.equal(compute({cleared:true}).estimate,null)
    assert.equal(compute({}).estimate?.probability,personal ? .15*.7 : undefined)
  }
})

test('a partial report recalculates after a distribution crosses the threshold in either direction',()=>{
  const answers = {education:choice(1),correct:choice(0)}
  const computed = count=>makeReport({answers,stats:publishedStats([
    {topic:'correct',option_index:0,total:count},
    {topic:'education',option_index:1,total:10},
    {topic:'education',option_index:2,total:40},
  ])})
  for (const n of [49,50,49]) {
    const model = computed(n)
    assert.equal(model.comparableAnswers,2)
    assert.equal(model.comparable,n===50?2:1)
    assert.deepEqual(included(model),n===50?['correct','education']:['education'])
    assert.equal(model.estimate.probability,.2)
    assert.equal(byId(model,'correct').rate,n===50?1:undefined)
  }
  const missing = makeReport({answers,stats:false})
  assert.equal(missing.comparable,0)
  assert.equal(missing.estimate,null)
  assert.equal(makeReport({answers:{},stats:site}).checked,0)
})

test('all archived replacements ignore stale caches, local overrides and current namesakes',()=>{
  const oldIds = ['solve','curiosity','coping','decision','open']
  const answers = Object.fromEntries([...oldIds,'correct'].map(id=>[id,choice(1)]))
  const changes = Object.fromEntries(oldIds.map(id=>[id,{rate:.5,checked:true}]))
  const stale = Object.fromEntries(oldIds.map(id=>[id,{n:80,counts:[20,20,20,20]}]))
  const stats = {choices:{...site.choices,...stale,inquiry:{n:100,counts:[0,100,0,0,0]}}}
  for (const version of [1,2,3]) {
    const model = makeReport({answers,version,changes,stats})
    assert.deepEqual(included(model),['correct'])
    assert.equal(model.estimate.probability,.15)
    assert.equal(model.answered,6)
    assert.equal(model.comparableAnswers,1)
    for (const id of oldIds) {
      const row = byId(model,id)
      assert.equal(row.available,false,id)
      assert.equal(row.comparable,false,id)
      assert.equal(row.match,null,id)
      assert.equal(row.n,0,id)
    }
  }
  const changed = makeReport({answers:{inquiry:choice(1)},version:3,changes,stats})
  assert.deepEqual(included(changed),['inquiry'])
  assert.equal(changed.estimate.probability,1)
})
