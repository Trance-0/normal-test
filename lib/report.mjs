import { answerText, choiceOf, hasAnswer, sameChoice, sections, optionsOf } from './answers.mjs'
import { jointConditions, jointIds, projection, threshold } from './experiment.mjs'
import { report, reportQuestions } from './model.mjs'

const archived = q => !jointIds.includes(q.id) && q.id !== 'repair'

export function distributionFor(q, stats) {
  if (archived(q)) return null
  const found = stats?.choices?.[q.id]
  if (!Number.isSafeInteger(found?.n) || found.n < threshold ||
      !Array.isArray(found.counts) || found.counts.length !== optionsOf(q).length) return null
  // Array iteration methods skip holes. Each option needs its own explicit
  // nonnegative count, even when the other entries already sum to n.
  let total = 0
  for (let i=0;i<found.counts.length;i++) {
    if (!Object.hasOwn(found.counts,i)) return null
    const count = found.counts[i]
    if (!Number.isSafeInteger(count) || count<0) return null
    total += count
  }
  return total === found.n ? found : null
}

// A hand-entered percentage describes one specific choice. A change or skip
// invalidates that percentage, but leaves the question's checkbox alone.
export function settingsAfterEdit(changes,previous,answers) {
  if (previous === answers) return changes
  let result = changes
  for (const id of jointIds) {
    const setting = changes[id]
    if (!setting || previous[id]?.choice === answers[id]?.choice ||
        (setting.rate == null && setting.draft == null)) continue
    if (result === changes) result = {...changes}
    const updated = {...setting}
    delete updated.rate
    delete updated.draft
    if (Object.keys(updated).length) result[id] = updated
    else delete result[id]
  }
  return result
}

function selectedOptions(q, options) {
  if (!Array.isArray(options)) return []
  return [...new Set(options.filter(i=>Number.isInteger(i) && i>=0 && i<q.options.length))]
}

// Each answer contributes to one option. Add counts within a question,
// then multiply the resulting rates across questions.
function optionSample(distribution, options) {
  if (!distribution || !options.length) return
  const {counts,n} = distribution
  const yes = options.reduce((sum,i)=>sum+counts[i],0)
  return {yes,n,rate:yes/n}
}

// The experiment starts with all main questions enabled but no preset answers.
// Old proxy percentages and binary criteria never substitute for option counts.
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
    const change = changes[id]
    const distribution = distributionFor(q,stats)
    const options = personal ? [] : selectedOptions(q,change?.options)
    const comparable = selected !== null && !archived(q)
    const match = comparable ? sameChoice(distribution,selected) : null
    const sample = personal ? match : optionSample(distribution,options)
    const available = jointIds.includes(id) && (!personal || comparable)
    const checked = (!personal || answered) && (change?.checked ?? changes.cleared !== true)
    const specified = Number.isFinite(change?.rate) && change.rate >= 0 && change.rate <= 1
    const rate = specified ? change.rate : sample?.rate
    const source = specified ? '我的假设' : !sample ? '暂无比例' : personal ? '本站同选' : '本站选项占比'
    const included = checked && available && rate != null
    const total = archived(q) ? undefined : stats?.choiceTotals?.[id]
    return [id, { q, id, item, answer, checked, answered, available, rate, sample, selected, options, comparable, match,
      label:answerText(q,answer), source, included, specified,
      n: distribution?.n ?? (Number.isSafeInteger(total) && total >= 0 ? total : 0) }]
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
    comparableAnswers:rows.filter(row=>row.comparable).length,
    comparable:rows.filter(row=>row.match).length, included }
}
