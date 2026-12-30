import { activities } from './challenges.mjs'
import { drafts } from './drafts.mjs'

export const trials = activities.map(({id,short},i) => ({
  id, path:'/try/'+id, label:'ABC'[i]+' '+short,
}))
export const versions = drafts.map((_,i) => {
  const id = String(i+1).padStart(2,'0')
  return {id, path:'/writing/'+id, label:id}
})

// Old /try links use ?task=. Only known tab IDs can enter a shared URL.
export function trialIndex(task, legacyTask) {
  return Math.max(0,trials.findIndex(tab => tab.id === (task ?? legacyTask)))
}
