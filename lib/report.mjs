import { answerText, choiceOf, hasAnswer, sameChoice, sections, optionsOf } from './answers.mjs'
import { jointConditions, jointIds, projection, threshold } from './experiment.mjs'
import { report, reportQuestions } from './model.mjs'
import { references } from './references.mjs'

export function distributionFor(q, stats) {
  const found = stats?.choices?.[q.id]
  if (!Number.isSafeInteger(found?.n) || found.n < threshold ||
      !Array.isArray(found.counts) || found.counts.length !== optionsOf(q).length ||
      found.counts.some(n => !Number.isSafeInteger(n) || n < 0) ||
      found.counts.reduce((sum,n) => sum+n, 0) !== found.n) return null
  return found
}

// The checkbox selects a question. Unanswered, inapplicable or dependent items
// cannot silently become events in the independent product.
export function makeReport({ answers, version, stats, changes = {} } = {}) {
  const personal = answers != null
  const list = personal ? reportQuestions(answers,version) : jointConditions
  const entries = report(answers || {}, list)
  const byId = new Map(list.map((q,i) => {
    const id = q.id
    const item = entries[i]
    const answer = answers?.[id]
    const selected = choiceOf(q,answer)
    const answered = hasAnswer(q,answer)
    const result = stats?.data?.[id]
    const sample = Number.isSafeInteger(result?.n) && result.n >= threshold &&
      Number.isSafeInteger(result.yes) && result.yes >= 0 && result.yes <= result.n
      ? {n:result.n, yes:result.yes, rate:result.yes/result.n} : undefined
    const ref = references[id]
    const change = changes[id]
    const checked = (!personal || answered) &&
      (change?.checked ?? (personal || Boolean(sample || ref?.enabled)))
    const observed = !personal || ['record','observed','discuss'].includes(item.status)
    const available = jointIds.includes(id) && observed
    const specified = Number.isFinite(change?.rate) && change.rate >= 0 && change.rate <= 1
    const rate = specified ? change.rate : sample?.rate ?? ref?.rate
    const isProxy = ref && !ref.enabled && !sample && !specified
    const usable = available && rate != null && (!isProxy || change?.useReference)
    const source = specified ? '我的假设' : sample ? '本站符合率' :
      ref ? (ref.kind === 'proxy' || !ref.enabled ? '间接参照' : '研究参照') : '暂无参照'
    const match = q.type === 'route' ? null : sameChoice(distributionFor(q,stats),selected)
    const total = stats?.choiceTotals?.[id]
    return [id, { q, id, item, answer, checked, answered, available, rate, sample, ref, selected, match,
      label:answerText(q,answer), source, isProxy, included:Boolean(checked && usable), specified,
      n: match?.n ?? (Number.isSafeInteger(total) && total >= 0 ? total : 0) }]
  }))
  const groups = sections.map(section => ({
    ...section, rows:section.ids.map(id=>byId.get(id)).filter(Boolean),
  })).filter(g => g.rows.length)
  const rows = groups.flatMap(g => g.rows)
  const included = rows.filter(row => row.included)
  const rates = Object.fromEntries(included.map(row=>[row.id,row.rate]))
  const estimate = included.length ? projection(rates, included.map(row=>row.id)) : null
  return { groups, entries, rows, estimate, personal,
    checked:rows.filter(row=>row.checked).length, answered:rows.filter(row=>row.answered).length,
    comparableAnswers:rows.filter(row=>row.selected!==null && row.q.type!=='route').length,
    comparable:rows.filter(row=>row.match).length, included }
}
