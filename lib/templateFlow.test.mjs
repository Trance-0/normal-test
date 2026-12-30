import test from 'node:test'
import assert from 'node:assert/strict'
import { routes } from './routes.mjs'
import { rankProfiles } from './matching.mjs'
import { datingTemplate, friendshipTemplate } from './templates.mjs'
import { answerFormatKey, templateCode, templateFromCode, templatePath, parseTemplateJSON, maxFileBytes } from './templateFlow.mjs'

test('all template routes are real and round trip both built-in and custom templates',()=>{
  const custom = {...friendshipTemplate,title:'山地骑行 🚲'}
  for (const tab of ['','answer','filter','edit','json']) {
    for (const t of [datingTemplate,friendshipTemplate,custom]) {
      const u = new URL(templatePath(tab,templateCode(t)),'https://example.org')
      assert.ok(routes.some(r=>r.path===u.pathname && r.screen==='templates' && r.tab===tab))
      assert.equal(u.search,'')
      assert.deepEqual(templateFromCode(u.hash.slice(1)),t)
    }
  }
  assert.throws(()=>templateFromCode('private=secret'))
  assert.throws(()=>templateCode({...custom,answers:{time:'flexible'}}))
  assert.throws(()=>templatePath('../records',''))
})

test('accept agent output only after parsing and validation',()=>{
  const json = JSON.stringify(friendshipTemplate)
  for (const text of [json,'\ufeff'+json,'\x60\x60\x60json\n'+json+'\n\x60\x60\x60']) {
    assert.deepEqual(parseTemplateJSON(text),friendshipTemplate)
  }
  for (const text of ['', 'invalid', '[]',' '.repeat(maxFileBytes)+json, '{"version":1,"answers":{}}']) {
    assert.throws(()=>parseTemplateJSON(text))
  }
})

test('edits to criteria re-score the same data, incompatible question edits separate the answers',()=>{
  const t = structuredClone(friendshipTemplate)
  const records = [{name:'甲',answers:{activity:'ball',time:'morning',duration:45}}]
  assert.equal(rankProfiles(t,records)[0].status,'pass')
  t.questions[0].target=['walk']
  t.questions[1].weight=80
  t.questions[2].target.max=60
  t.questions.reverse()
  t.questions[1].options.reverse()
  assert.equal(answerFormatKey(t),answerFormatKey(friendshipTemplate))
  assert.equal(rankProfiles(t,records)[0].status,'fail')
  t.questions[0].options[0].range.max=20
  assert.notEqual(answerFormatKey(t),answerFormatKey(friendshipTemplate))
})
