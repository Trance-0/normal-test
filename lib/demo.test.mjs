import test from 'node:test'
import assert from 'node:assert/strict'
import { picked, validPicks } from './answers.mjs'
import { activeQuestions, questions } from './model.mjs'
import { makeReport } from './report.mjs'
import { drawDemo } from './demo.mjs'

test('demo draws only active current questions, including each possible follow-up branch',()=>{
  const promise = questions.findIndex(q=>q.id==='promise')
  for (const choice of [0,1,2,3,4]) {
    let calls = 0
    const answers = drawDemo(()=>calls++===promise ? (choice+.5)/5 : 0)
    const active = activeQuestions(answers)
    assert.equal(answers.promise.choice,choice)
    assert.equal(Object.hasOwn(answers,'repair'),choice<4)
    assert.equal(calls,choice<4?18:17)
    assert.deepEqual(Object.keys(answers),active.map(q=>q.id))
    assert.ok(validPicks(picked(answers)))
    const report = makeReport({answers})
    assert.equal(report.answered,active.length)
    assert.equal(report.checked,active.length)
    assert.equal(report.estimate,null)
  }
})

test('demo can reach every option and each draw owns independent answer objects',()=>{
  const first = drawDemo(()=>0)
  const next = drawDemo(()=>0)
  assert.deepEqual(first,next)
  for (const [i,q] of questions.entries()) {
    assert.notEqual(first[q.id],next[q.id])
    assert.deepEqual(first[q.id],{choice:0})
    for (let k=0;k<q.options.length;k++) {
      let calls = 0
      const answers = drawDemo(()=>calls++===i ? (k+.5)/q.options.length : 0)
      assert.deepEqual(answers[q.id],{choice:k},q.id)
    }
  }
  const last = drawDemo(()=>1-Number.EPSILON)
  assert.equal(last.repair,undefined)
  for (const q of activeQuestions(last)) assert.deepEqual(last[q.id],{choice:q.options.length-1})
  first.correct.choice = 2
  assert.equal(next.correct.choice,0)
})
