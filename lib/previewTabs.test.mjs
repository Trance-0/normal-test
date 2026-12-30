import assert from 'node:assert/strict'
import test from 'node:test'
import { activities } from './challenges.mjs'
import { drafts } from './drafts.mjs'
import { trialIndex, trials, versions } from './previewTabs.mjs'

test('Each preview has its own link without any answers or query parameters', () => {
  assert.deepEqual(trials.map(tab=>tab.path), ['/try/route','/try/schedule','/try/sort'])
  assert.equal(versions.length,drafts.length)
  assert.equal(trials.length,activities.length)
  assert.deepEqual(versions.map(tab=>tab.path),drafts.map((_,i)=>'/writing/'+String(i+1).padStart(2,'0')))
  const tabs = [...trials,...versions]
  assert.equal(new Set(tabs.map(tab=>tab.path)).size,tabs.length)
  for (const {id,label,path} of tabs) {
    assert.ok(label.trim())
    assert.ok(path.endsWith('/'+id))
    assert.match(path,/^\/(try|writing)\/[a-z0-9]+$/)
  }
})

test('Old task links still select the correct preview and cannot override static paths', () => {
  for (const [index,{id}] of activities.entries()) {
    assert.equal(trialIndex(undefined,id),index)
    assert.equal(trialIndex(id,'sort'),index)
  }
  for (const incoming of [undefined,'','unknown','sort#secret','?task=sort',['sort','schedule']])
    assert.equal(trials[trialIndex(undefined,incoming)].path,'/try/route')
})
