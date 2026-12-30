import test from 'node:test'
import assert from 'node:assert/strict'
import { activeQuestions, archiveVersion, questions, report, reportQuestions, shareSummary } from './model.mjs'
import { picked, validPicks } from './answers.mjs'

test('A skipped question never implies a negative result', () => {
  assert.equal(new Set(questions.map(q => q.id)).size, questions.length)
  assert.ok(report({}).every(row => ['unknown', 'private'].includes(row.status)))
  assert.deepEqual(shareSummary(report({})), [])
})

test('Improving a process never pre-fills or suppresses the separate sharing question', () => {
  for (const choice of [0, 1, 2, 3, 4, undefined]) {
    const answers = { improve: { choice } }
    assert.ok(activeQuestions(answers).some(q => q.id === 'value'))
    assert.equal(report(answers).find(q => q.id === 'value').status, 'unknown')
    answers.value = { choice: 2 }
    assert.equal(report(answers).find(q => q.id === 'value').status, 'discuss')
  }
})

test('Behavioral options can support or contradict the criterion, and skipped examples stay unknown', () => {
  for (const q of questions.filter(q => !q.type)) {
    assert.ok(q.options.length <= 5, q.id)
    assert.ok(q.options.some(option => option.status === 'record'), q.id)
    assert.ok(q.options.some(option => option.status === 'discuss'), q.id)
    for (const [essayOutcome, status] of [[1, 'record'], [0, 'discuss'], [null, 'unknown'], [undefined, 'unknown']]) {
      const answer = { note: 'secret', essayOutcome }
      const row = report({[q.id]: answer}).find(entry => entry.id === q.id)
      assert.equal(row.status, status, q.id)
      assert.doesNotMatch(JSON.stringify(row), /secret/)
      assert.equal(report({[q.id]: { note: ' ', essayOutcome }}).find(entry => entry.id === q.id).status, 'unknown')
    }
  }
  for (const id of ['improve','value','trust','group','contact']) {
    assert.equal(report({[id]: {choice: 3}}).find(row => row.id === id).status, 'unknown')
  }
})

test('Three first actions are distinct but equally recognized, and no opportunity stays unknown',()=>{
  for (const id of ['inquiry','welcome','judgment','regulate']) {
    const question = questions.find(q=>q.id===id)
    assert.match(question.title,/先/)
    assert.equal(new Set(question.options.map(o=>o.label)).size,5)
    const outcomes = question.options.map((_,choice)=>report({[id]:{choice}}).find(row=>row.id===id))
    assert.deepEqual(outcomes.map(row=>row.status),['record','record','record','discuss','unknown'])
    assert.equal(new Set(outcomes.slice(0,3).map(row=>row.detail)).size,3)
    for (const choice of [0,1,2,3,4]) assert.deepEqual(picked({[id]:{choice}}),{[id]:choice})
  }
  assert.deepEqual(questions.find(q=>q.id==='improve').options.map(o=>o.status),
    ['record','record','discuss','unknown','unknown'])
})

test('Archives retain the meanings of all five rewritten questions, including early v3 previews',()=>{
  assert.equal(archiveVersion,3)
  const updated = {inquiry:'curiosity',improve:'solve',welcome:'open',judgment:'decision',regulate:'coping'}
  const previous = Object.fromEntries(Object.values(updated).map(id=>[id,{choice:2}]))
  const current = Object.fromEntries(Object.keys(updated).map(id=>[id,{choice:1}]))
  for (const version of [1,2,3]) {
    const list = reportQuestions(previous,version)
    const entries = report(previous,list)
    for (const [now,then] of Object.entries(updated)) {
      assert.equal(entries.find(row=>row.id===then).status,'discuss')
      assert.equal(list.find(row=>row.id===then).options.length,4)
      assert.ok(!entries.some(row=>row.id===now))
    }
  }
  const both = {...previous,...current}
  assert.deepEqual(reportQuestions(both),activeQuestions(current))
  assert.deepEqual(picked(both),picked(current))
  assert.deepEqual(picked(previous),{})
  const preview = reportQuestions({solve:{choice:2},inquiry:{choice:1}},3)
  assert.ok(preview.some(q=>q.id==='solve'))
  assert.ok(preview.some(q=>q.id==='inquiry'))
  assert.ok(!preview.some(q=>['improve','curiosity'].includes(q.id)))
})

test('Essays cannot score interactive tasks or private notes, and an unfinished second attempt is distinct from a skip', () => {
  const answer = {note: 'secret', essayOutcome: 1}
  const entries = report({odds: answer, cost: answer, route: answer, setback: answer},reportQuestions({},1))
  assert.ok(entries.every(row => row.status === 'private' || row.status === 'unknown'))
  const status = route => report({route},reportQuestions({route},1)).find(row => row.id === 'route').status
  assert.equal(status({ attempted: true }), 'discuss')
  assert.equal(status({ attempted: true, completed: true }), 'observed')
})

test('Only math answers are observed in the main test. A game outcome stays in the old archive.', () => {
  const entries = report({ route: { completed: true }, odds: { choice: 1 }, cost: { choice: 2 } })
  assert.deepEqual(entries.filter(e => e.status === 'observed').map(e => e.id), ['odds', 'cost'])
  for (const q of questions.filter(q => q.options)) {
    assert.equal(q.options.filter(o => o.status === 'observed').length, q.type === 'math' ? 1 : 0)
    for (const option of q.options) assert.ok(option.label && (option.detail || option.status === 'unscored'))
  }
})

test('Exclude sensitive topics and all notes from the summary', () => {
  const personal = ['education', 'coping', 'regulate', 'trust', 'boundary', 'setback','promise','repair']
  const answers = Object.fromEntries(personal.map(key => [key, { choice: 0, note: 'secret' }]))
  assert.deepEqual(shareSummary(report(answers)), [])
  for (const version of [1,2,3]) assert.deepEqual(shareSummary(report(answers,reportQuestions(answers,version))),[])
  assert.deepEqual(shareSummary(report({ ...answers, hobby: { choice: 0, note: 'secret' } })), ['经历回顾 · 自主探索'])
})

test('Follow up only on a real event, do not send a stale follow-up after a changed answer', () => {
  for (const choice of [0,1,2,3,4,undefined,-1,99]) {
    const answers = { promise:{choice}, repair:{choice:1} }
    const eligible = [0,1,2,3].includes(choice)
    assert.equal(activeQuestions(answers).some(q=>q.id==='repair'),eligible)
    assert.equal('repair' in picked(answers),eligible)
    assert.equal(validPicks({promise:choice,repair:1}),eligible)
  }
})

test('Legacy archives retain their game and private note and have no new promise questions', () => {
  const old = {route:{completed:true},setback:{note:'only me'}}
  const list = reportQuestions(old,1)
  assert.equal(list.length,18)
  assert.ok(!list.some(q=>['promise','repair'].includes(q.id)))
  assert.equal(list.find(q=>q.id==='setback').options.length,0)
  assert.equal(report(old,list).find(item=>item.id==='route').status,'observed')
  assert.deepEqual(picked(old),{})
  assert.doesNotMatch(JSON.stringify(report(old,list)),/only me/)
})

test('First question matches approved restaurant example in draft 10', async () => {
  const { drafts } = await import('./drafts.mjs')
  const approved = drafts[9]
  assert.equal(questions[0].title, approved.title)
  assert.equal(questions[0].hint, approved.hint)
  assert.deepEqual(questions[0].options.map(o => o.label), approved.options)
  assert.deepEqual(questions[0].options.map(o => o.status), ['record', 'discuss', 'discuss', 'unknown'])
})
