import { activeQuestions, questions } from './model.mjs'

// Uniform samples illustrate the controls only. No real respondent is used.
export function drawDemo(random = Math.random) {
  const answers = {}
  for (const q of questions) {
    if (q.id === 'repair' && !activeQuestions(answers).includes(q)) continue
    answers[q.id] = {choice: Math.floor(random() * q.options.length)}
  }
  return answers
}
