import test from 'node:test'
import assert from 'node:assert/strict'
import { activeQuestions, questions, report, shareSummary } from './model.mjs'

test('A skipped question never implies a negative result', () => {
  assert.equal(new Set(questions.map(q => q.id)).size, questions.length)
  assert.ok(report({}).every(row => ['unknown', 'private'].includes(row.status)))
  assert.deepEqual(shareSummary(report({})), [])
})

test('Solving a problem never pre-fills or suppresses the separate sharing question', () => {
  for (const choice of [0, 1, 2, 3, undefined]) {
    const answers = { solve: { choice } }
    assert.ok(activeQuestions(answers).some(q => q.id === 'value'))
    assert.equal(report(answers).find(q => q.id === 'value').status, 'unknown')
    answers.value = { choice: 2 }
    assert.equal(report(answers).find(q => q.id === 'value').status, 'discuss')
  }
})

test('Behavioral options can support or contradict the criterion, and skipped examples stay unknown', () => {
  for (const q of questions.filter(q => !q.type)) {
    assert.ok(q.options.length <= 4, q.id)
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
  for (const id of ['solve','value','trust','group','contact','coping']) {
    assert.equal(report({[id]: {choice: 3}}).find(row => row.id === id).status, 'unknown')
  }
})

test('Essays cannot score interactive tasks or private notes, and an unfinished second attempt is distinct from a skip', () => {
  const answer = {note: 'secret', essayOutcome: 1}
  const entries = report({odds: answer, cost: answer, route: answer, setback: answer})
  assert.ok(entries.every(row => row.status === 'private' || row.status === 'unknown'))
  const status = route => report({route}).find(row => row.id === 'route').status
  assert.equal(status({ attempted: true }), 'discuss')
  assert.equal(status({ attempted: true, completed: true }), 'observed')
})

test('Only completed route and correct choices count as observed performance', () => {
  const entries = report({ route: { completed: true }, odds: { choice: 1 }, cost: { choice: 2 } })
  assert.deepEqual(entries.filter(e => e.status === 'observed').map(e => e.id), ['odds', 'cost', 'route'])
  for (const q of questions.filter(q => q.options)) {
    assert.equal(q.options.filter(o => o.status === 'observed').length, q.type === 'math' ? 1 : 0)
    for (const option of q.options) assert.ok(option.label && option.detail)
  }
})

test('Exclude sensitive topics and all notes from the summary', () => {
  const personal = ['education', 'coping', 'trust', 'boundary', 'setback']
  const answers = Object.fromEntries(personal.map(key => [key, { choice: 0, note: 'secret' }]))
  assert.deepEqual(shareSummary(report(answers)), [])
  assert.deepEqual(shareSummary(report({ ...answers, hobby: { choice: 0, note: 'secret' } })), ['经历回顾 · 自主探索'])
})

test('First question matches approved restaurant example in draft 10', async () => {
  const { drafts } = await import('./drafts.mjs')
  const approved = drafts[9]
  assert.equal(questions[0].title, approved.title)
  assert.equal(questions[0].hint, approved.hint)
  assert.deepEqual(questions[0].options.map(o => o.label), approved.options)
  assert.deepEqual(questions[0].options.map(o => o.status), ['record', 'discuss', 'discuss', 'unknown'])
})
