import assert from 'node:assert/strict'
import test from 'node:test'
import { questions } from './model.mjs'
import { papers } from './papers.mjs'

test('Every question, including private reflection, has an annotated paper', () => {
  assert.deepEqual(Object.keys(papers).sort(), questions.map(q => q.id).sort())
  for (const {id} of questions) {
    const p = papers[id]
    assert.match(p.doi, /^10\.\d{4,9}\/\S+$/)
    assert.ok(p.authors && p.year && p.title && p.note)
  }
})
