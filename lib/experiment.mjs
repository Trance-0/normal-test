import { questions, report } from './model.mjs'

export const threshold = 50
export const conditions = questions.filter(q => q.type !== 'reflection')
export const allIds = conditions.map(q => q.id)
export const population = 10000

// A skipped question and no comparable opportunity are both unobserved.
export function classify(answers) {
  return Object.fromEntries(report(answers).filter(row => row.status !== 'private')
    .map(row => [row.id, row.status === 'unknown' ? null : Number(['observed','record'].includes(row.status))]))
}

export function projection(rates, enabled = allIds) {
  let probability = 1
  const steps = enabled.map(id => {
    const rate = rates[id]
    if (!Number.isFinite(rate) || rate < 0 || rate > 1) throw new RangeError('无效概率')
    probability *= rate
    return { id, rate, probability, expected: population * probability }
  })
  return { probability, expected: population * probability, steps }
}

// Suppress counts for small cells. No per-participant rows leave the database.
export function publishedStats(rows) {
  const data = {}
  for (const row of rows) {
    const n = Number(row.total)
    const yes = Number(row.positive)
    if (n >= threshold && yes >= 0 && yes <= n) data[row.topic] = { n, yes, rate: yes / n }
  }
  const progress = Number(rows.find(row => row.topic === 'sample')?.total || 0)
  delete data.sample
  return { progress, data }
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
