import { validateTemplate } from './matching.mjs'
import { datingTemplate, friendshipTemplate, encodeTemplate, decodeTemplate } from './templates.mjs'

export const maxFileBytes = 4 * 1024 * 1024

// Compact built-in links. Custom templates never leave the fragment.
export function templateCode(value) {
  const template = validateTemplate(value)
  const data = JSON.stringify(template)
  if (data === JSON.stringify(datingTemplate)) return ''
  if (data === JSON.stringify(friendshipTemplate)) return 'weekend'
  return encodeTemplate(template)
}

export function templateFromCode(code) {
  if (code === '') return datingTemplate
  if (code === 'weekend') return friendshipTemplate
  return decodeTemplate(code)
}

export function templatePath(tab,code) {
  if (!['','answer','filter','edit','json'].includes(tab)) throw new Error('没有这个模板页面。')
  return '/templates' + (tab ? '/'+tab : '') + (code ? '#'+code : '')
}

export function parseTemplateJSON(text) {
  if (typeof text!=='string' || new TextEncoder().encode(text).length > maxFileBytes)
    throw new Error('请使用 4 MiB 以内的 JSON 文件。')
  const data = text.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n\s*```$/i,'$1')
  let value
  try { value = JSON.parse(data) }
  catch { throw new Error('读不懂这段 JSON，请检查引号、逗号和括号。') }
  return validateTemplate(value)
}

// A change to targets, weights or order must re-score the existing data.
// If the meaning of an answer changes, never silently apply it to a new question.
export function answerFormatKey(template) {
  const byId = (a,b)=>a.id===b.id?0:a.id<b.id?-1:1
  return JSON.stringify(validateTemplate(template).questions.sort(byId).map(q=>[
    q.id,q.type,q.label,q.unit||'',q.options.sort(byId)
  ]))
}
