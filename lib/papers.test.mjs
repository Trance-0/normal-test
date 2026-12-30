import assert from 'node:assert/strict'
import test from 'node:test'
import { questions } from './model.mjs'
import { drawStudies, papers } from './papers.mjs'

const active = questions.map(q => q.id)
const archivedAndTrial = ['route', 'schedule', 'setback']

test('All questions and retained activities have distinct, locatable sources', () => {
  const topics = new Set([...active, ...archivedAndTrial])
  assert.deepEqual(new Set(Object.keys(papers)), topics)
  for (const id of topics) {
    const studies = papers[id]
    assert.ok(Array.isArray(studies) && studies.length >= 3, id)
    assert.equal(new Set(studies.map(p => p.doi.toLowerCase())).size, studies.length, id)
    for (const p of studies) {
      assert.match(p.doi, /^10\.\d{4,9}\/\S+$/, id)
      assert.equal(new URL(p.evidence).protocol, 'https:', id)
      assert.ok(Number.isInteger(p.year) && p.year > 1900, id)
      for (const field of ['authors', 'title', 'sample', 'note', 'locator'])
        assert.ok(p[field]?.trim(), id + ' ' + p.doi + ' ' + field)
    }
  }
})

// A paper needs one documented sample, or a stated total across its experiments.
// Never add different groups from the paper here, or count repeated encounters as people.
test('Each active question has three large participant samples or research reviews', () => {
  for (const id of active) {
    const verified = papers[id].filter(p => p.review || p.participants >= 300)
    assert.ok(verified.length >= 3, id)
    for (const p of verified) {
      if (p.review) continue
      const sample = p.sample.replaceAll(',', '').replace(/(\d+) 万/g, (_, n) => String(n * 10000))
      assert.ok(Number.isInteger(p.participants) && sample.includes(String(p.participants)), p.doi)
    }
  }
})

test('Archived and trial research keeps unit counts separate', () => {
  for (const id of archivedAndTrial) {
    const large = papers[id].filter(p => p.review || p.participants >= 300 || p.observations >= 300)
    assert.ok(large.length >= 3, id)
    for (const p of large.filter(p => p.observations)) {
      assert.equal(p.participants, undefined, p.doi)
      assert.ok(p.sample.replaceAll(',', '').includes(String(p.observations)), p.doi)
    }
  }
})

test('The first and last article of every topic can be drawn without changing the library', () => {
  const first = drawStudies(() => 0)
  const last = drawStudies(() => 1 - Number.EPSILON)
  for (const [id, list] of Object.entries(papers)) {
    assert.equal(first[id], 0, id)
    assert.equal(last[id], list.length - 1, id)
  }
})

test('Papers provide context only, without rates for scoring or population estimates', () => {
  for (const study of Object.values(papers).flat()) {
    for (const key of ['benchmark', 'rate', 'passRate', 'proxy'])
      assert.ok(!Object.hasOwn(study, key), study.doi + ' ' + key)
  }
})
