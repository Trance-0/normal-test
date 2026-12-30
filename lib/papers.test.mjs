import assert from 'node:assert/strict'
import test from 'node:test'
import { questions } from './model.mjs'
import { drawStudies, papers } from './papers.mjs'
import { references, surveyReferences } from './references.mjs'

const active = questions.map(q => q.id)
const archivedAndTrial = ['route', 'schedule']

test('All questions and retained activities have distinct, locatable sources', () => {
  const topics = new Set([...active, ...archivedAndTrial])
  assert.deepEqual(new Set(Object.keys(papers)), topics)
  for (const id of topics) {
    const studies = papers[id]
    assert.ok(Array.isArray(studies) && studies.length >= 3, id)
    assert.equal(new Set(studies.map(p => p.doi.toLowerCase())).size, studies.length, id)
    assert.ok(studies.filter(p => p.benchmark).length <= 1, id)
    for (const p of studies) {
      assert.match(p.doi, /^10\.\d{4,9}\/\S+$/, id)
      assert.equal(new URL(p.evidence).protocol, 'https:', id)
      assert.ok(Number.isInteger(p.year) && p.year > 1900, id)
      for (const field of ['authors', 'title', 'sample', 'note', 'locator'])
        assert.ok(p[field]?.trim(), id + ' ' + p.doi + ' ' + field)
      if (!p.benchmark) continue
      assert.ok(p.benchmark.label.trim(), p.doi)
      assert.ok(p.benchmark.rate >= 0 && p.benchmark.rate <= 1, p.doi)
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

test('Archived route and trial scheduling research keeps unit counts separate', () => {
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

test('Each numerical reference specifies the measured population and source', () => {
  for (const collection of [references, surveyReferences]) {
    for (const [id, ref] of Object.entries(collection)) {
      assert.ok(active.includes(id), id)
      assert.equal(ref.kind, 'proxy', id)
      assert.equal(typeof ref.enabled, 'boolean', id)
      assert.ok(Number.isFinite(ref.rate) && ref.rate >= 0 && ref.rate <= 1, id)
      assert.equal(new URL(ref.url).protocol, 'https:', id)
      assert.ok(ref.source.trim() && ref.denominator.trim() && ref.detail.trim(), id)
      if (ref !== surveyReferences[id]) {
        const study = papers[id].find(p => p.evidence === ref.url)
        assert.equal(study?.benchmark?.rate, ref.rate, id)
        assert.equal(ref.enabled, false, id)
      }
    }
  }
})

test('Rates count people, not appointments, pooled effects, trajectories or model outputs', () => {
  assert.equal(references.odds.rate, .34)
  assert.equal(references.cost.rate, .456)
  assert.equal(references.trust.rate, .543)
  assert.equal(references.correct.rate, 153 / 219)
  assert.equal(references.solve.rate, 59 / 993)
  for (const id of ['promise', 'repair', 'route', 'schedule', 'setback', 'boundary'])
    assert.equal(references[id], undefined, id)
})
