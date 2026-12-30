import { activeQuestions, questions, report } from './model.mjs'
import { optionsOf } from './answers.mjs'

export const threshold = 50
export const conditions = questions.filter(q => q.type !== 'reflection')
export const allIds = conditions.map(q => q.id)
// The follow-up on repair has a different opportunity set. Requiring an
// answer there would exclude people who had nothing to repair.
export const jointConditions = activeQuestions({}).filter(q => allIds.includes(q.id))
export const jointIds = jointConditions.map(q => q.id)
// Version 1 sent one binary result per condition, never the selected options.
export const legacyIds = [
  'correct','hobby','curiosity','education','solve','value','trust','group','contact',
  'open','decision','blindspot','odds','cost','route','coping','boundary',
]
// A complete ballot is comparable only across identical sets of conditions.
export const voteVersion = 3
export const currentJoint = 'joint:v' + voteVersion + ':' + [...jointIds].sort().join(',')
export const population = 10000

// A skipped question and no comparable opportunity are both unobserved.
export function classify(answers) {
  const active = new Set(activeQuestions(answers).map(q => q.id))
  const statuses = new Map(report(answers).map(row => [row.id, row.status]))
  return Object.fromEntries(allIds.map(id => {
    const status = active.has(id) && statuses.get(id)
    return [id, ['observed','record'].includes(status) ? 1 : status === 'discuss' ? 0 : null]
  }))
}

export function projection(rates, enabled = jointIds) {
  let probability = 1
  const steps = enabled.map(id => {
    const rate = rates[id]
    if (!Number.isFinite(rate) || rate < 0 || rate > 1) throw new RangeError('无效概率')
    probability *= rate
    return { id, rate, probability, expected: population * probability }
  })
  return { probability, expected: population * probability, steps }
}

// A choice can be observed even when the corresponding condition is unknown.
// Apply the minimum independently to each distribution, not to each option.
export function publishedStats(rows) {
  const data = {}
  const choices = {}
  const choiceTotals = {}
  const totals = new Map()
  const joint = { n:0, questionCount:jointIds.length, ids:jointIds }
  let progress = 0
  let versionProgress = 0
  for (const row of rows) {
    const n = Number(row.total)
    if (!Number.isSafeInteger(n) || n < 0) continue
    if (row.option_index != null) {
      const q = questions.find(item => item.id === row.topic)
      if (!q) continue
      const counts = totals.get(q.id) ?? Array(optionsOf(q).length).fill(0)
      const i = row.option_index
      if (Number.isInteger(i) && i >= 0 && i < counts.length) {
        counts[i] = n
        totals.set(q.id, counts)
      }
      continue
    }
    if (row.topic === 'sample') { progress = n; continue }
    // Both option-based questionnaires contribute to unchanged distributions.
    if (row.topic === 'sample:v2' || row.topic === 'sample:v3') { versionProgress += n; continue }
    const topic = row.topic === currentJoint ? 'joint' : row.topic
    if (row.topic !== currentJoint && !allIds.includes(row.topic)) continue
    const yes = Number(row.positive)
    if (!Number.isSafeInteger(yes) || yes < 0 || yes > n) continue
    if (topic === 'joint') joint.n = n
    if (n >= threshold) data[topic] = { n, yes, rate: yes / n }
  }
  for (const [id,counts] of totals) {
    const n = counts.reduce((sum,count) => sum + count, 0)
    choiceTotals[id] = n
    if (n >= threshold) choices[id] = { n, counts }
  }
  return { progress, versionProgress, joint, data, choices, choiceTotals }
}

export function summarize(stats) {
  const available = conditions.filter(q => stats.data[q.id])
    .sort((a,b) => stats.data[b.id].rate - stats.data[a.id].rate)
  if (!available.length) return ''
  const describe = q => {
    const { yes, n, rate } = stats.data[q.id]
    return q.name + '有 ' + yes + '/' + n + ' 份符合（' + (100*rate).toFixed(1) + '%）'
  }
  if (available.length === 1) return describe(available[0]) + '。'
  if (stats.data[available[0].id].rate === stats.data[available.at(-1).id].rate)
    return '已公布的 ' + available.length + ' 项比例相同。' + describe(available[0]) + '。'
  return '已公布的 ' + available.length + ' 项中，' + describe(available[0]) + '，比例最高。' + describe(available.at(-1)) + '，比例最低。'
}
