import { questions, activeQuestions } from './model.mjs'

// Group by subject. A group's position says nothing about someone's score.
export const sections = [
  { slug:'learning', name:'兴趣与学习', ids:['hobby','inquiry','curiosity','education'] },
  { slug:'work', name:'做事与分享', ids:['correct','improve','solve','value','promise','repair'] },
  { slug:'reasoning', name:'判断与推理', ids:['judgment','decision','blindspot','odds','cost'] },
  { slug:'social', name:'人际交往', ids:['trust','group','contact','welcome','open','boundary'] },
  { slug:'coping', name:'应对变化', ids:['regulate','coping','setback','route'] },
]
export const routeOptions = ['第二次也完成了', '试过，没完成第二次']
export const optionsOf = q => q.type === 'route' ? routeOptions : q.options.map(o => o.label)
// Unchanged answers keep their save receipt, including when revisiting a
// question from the report. A hidden follow-up never survives a changed answer.
export function changeAnswer(answers, id, choice, original) {
  if ((answers[id]?.choice ?? null) === choice) return answers
  const next = {...answers}
  if (choice === null) delete next[id]
  else next[id] = {choice}
  const active = new Set(activeQuestions(next).map(q => q.id))
  for (const key of Object.keys(next)) if (!active.has(key)) delete next[key]
  // If the user changes their mind within the same edit, the original
  // follow-up is still available. A committed skip is different.
  if (original && original[id]?.choice === choice) {
    for (const key of Object.keys(original)) {
      if (key !== id && active.has(key) && !next[key]) next[key] = original[key]
    }
  }
  if (original && Object.keys(original).length === Object.keys(next).length &&
      Object.keys(next).every(key => original[key]?.choice === next[key].choice)) return original
  return next
}
export function choiceOf(q, answer) {
  if (!answer) return null
  if (q.type === 'route') return answer.completed ? 0 : answer.attempted ? 1 : null
  if (!q.type && answer.note?.trim() && Object.hasOwn(answer,'essayOutcome')) return null
  return Number.isInteger(answer.choice) && q.options[answer.choice] ? answer.choice : null
}
export function picked(answers) {
  const result = {}
  for (const q of activeQuestions(answers)) {
    const index = choiceOf(q, answers[q.id])
    if (index !== null) result[q.id] = index
  }
  return result
}
export function validPicks(picks) {
  if (!picks || typeof picks !== 'object' || Array.isArray(picks)) return false
  const keys = Object.keys(picks)
  if (keys.includes('repair') && (!keys.includes('promise') || picks.promise >= 4)) return false
  return !!keys.length && keys.every(id => {
    const q = questions.find(q => q.id === id)
    return q && Number.isInteger(picks[id]) && picks[id] >= 0 && picks[id] < optionsOf(q).length
  })
}
export function fromPicks(picks) {
  if (!validPicks(picks)) throw TypeError('Invalid selections')
  return Object.fromEntries(Object.entries(picks).map(([id,choice]) =>
    [id, questions.find(q=>q.id===id).type === 'route' ? {attempted:true, completed:choice === 0} : {choice}]))
}
export function answerText(q, answer) {
  const index = choiceOf(q,answer)
  if (index !== null) return optionsOf(q)[index]
  if (answer?.note?.trim()) return q.type === 'reflection' ? '私人笔记' :
    answer.essayOutcome === 1 ? '简答 · 符合' : answer.essayOutcome === 0 ? '简答 · 不符合' : '简答 · 不确定'
  return '跳过了'
}
export const hasAnswer = (q,answer) => choiceOf(q,answer) !== null || Boolean(answer?.note?.trim())
export function sameChoice(distribution, index) {
  if (index == null || !distribution || !Number.isSafeInteger(distribution.counts[index])) return null
  const { n, counts } = distribution
  return { count:counts[index], n, rate:counts[index]/n }
}
export const numberLabel = value => value.toLocaleString('zh-CN',{maximumFractionDigits:2})
export const rateLabel = rate => rate>0 && rate<.0001 ? '<0.01%' : numberLabel(100*rate)+'%'
