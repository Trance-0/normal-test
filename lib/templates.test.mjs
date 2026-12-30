import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { matchProfile, validateTemplate } from './matching.mjs'
import { datingTemplate, friendshipTemplate, makeAgentPrompt, encodeTemplate, decodeTemplate } from './templates.mjs'

const rawCode = data=>Buffer.from(JSON.stringify(data)).toString('base64url')
const both = [datingTemplate,friendshipTemplate]

test('both example templates validate and fit a URL fragment without any extra escaping',()=>{
  for (const template of both) {
    assert.deepEqual(validateTemplate(template),template)
    const hash = encodeTemplate(template)
    assert.match(hash,/^[A-Za-z0-9_-]+$/)
    assert.equal(hash,rawCode(template))
    const url = new URL('https://example.test/templates')
    url.hash = hash
    const other = decodeTemplate(url.hash.slice(1))
    assert.deepEqual(other,template)
    assert.notEqual(other.questions[0],template.questions[0])
    assert.equal(encodeTemplate(other),hash)
  }
})

test('the five illustrative dating conditions distinguish missing, exact, and partial answers',()=>{
  const t = datingTemplate
  assert.deepEqual(t.questions.map(q=>q.id),['height','weight','education','assets','income'])
  const answers = {height:165,weight:50,education:'bachelor',assets:1,income:15}
  const result = patch=>matchProfile(t,{...answers,...patch})
  assert.equal(result().minScore,100)
  assert.equal(result().status,'pass')
  assert.equal(result({income:14}).status,'fail')
  assert.equal(result({education:'college'}).status,'fail')
  assert.equal(result({income:null}).status,'unknown')
  const band = t.questions.find(q=>q.id==='income').options.find(o=>o.range.min===10)
  assert.equal(result({income:band.id}).status,'unknown')
  assert.equal(result({income:band.id}).minScore,70)
  assert.equal(result({income:band.id}).maxScore,100)
  assert.equal(result({weight:80,assets:0}).minScore,70)
  assert.equal(result({weight:80,assets:0}).status,'pass')
})

test('the last height band starts at 180, while exact height and family net assets respect their own boundaries',()=>{
  const [height,,,assets] = datingTemplate.questions
  assert.equal(assets.label,'家庭净资产（家庭资产减去家庭负债）')
  const band = height.options.at(-1)
  assert.equal(band.label,'180 及以上')
  assert.deepEqual(band.range,{min:180,minInclusive:true,max:null,maxInclusive:false})
  assert.equal(height.options.at(-2).range.max,180)
  assert.equal(height.options.at(-2).range.maxInclusive,false)
  const status = (id,value)=>matchProfile(datingTemplate,{[id]:value}).rows.find(r=>r.id===id).status
  assert.equal(status('height',band.id),'unknown')
  for (const n of [165,179.99,180,185]) assert.equal(status('height',n),'pass')
  for (const n of [164.99,185.01]) assert.equal(status('height',n),'fail')
  assert.equal(status('assets',0),'fail')
  assert.equal(status('assets',-.01),'fail')
  assert.equal(status('assets',.01),'pass')
})

test('the hobby example contains only activity, time and duration preferences',()=>{
  const t = friendshipTemplate
  assert.deepEqual(t.questions.map(q=>q.id),['activity','time','duration'])
  assert.equal(matchProfile(t,{activity:'walk',time:'flexible',duration:45}).minScore,100)
  assert.equal(matchProfile(t,{activity:'movie',time:'flexible',duration:45}).status,'fail')
})

test('Unicode, punctuation, omitted optional fields and open boundaries round trip',()=>{
  const t = {version:1,title:'  夜骑 🚲 # /?=+  ',questions:[{
    type:'numerical',id:'骑行.距离',label:'路程',required:false,weight:0,
    target:{min:-0.25,minInclusive:false}
  }]}
  const original = structuredClone(t)
  const expected = validateTemplate(t)
  assert.deepEqual(decodeTemplate(encodeTemplate(t)),expected)
  assert.deepEqual(decodeTemplate(rawCode(t)),expected)
  assert.deepEqual(expected.questions[0].options,[])
  assert.deepEqual(t,original)
})

test('agent instructions contain only the validated template, with clear JSON and range rules',()=>{
  const prompt = makeAgentPrompt(friendshipTemplate)
  for (const text of ['JSON','categorical','numerical','required','weight','maxInclusive','minInclusive','重叠','待确认']) {
    assert.ok(prompt.includes(text))
  }
  assert.ok(prompt.endsWith(JSON.stringify(friendshipTemplate,null,2)))
  assert.doesNotMatch(prompt,/"answers"|"profiles"|"minScore"|"maxScore"/)
})

test('links and prompts reject records, hidden fields, dangerous identifiers and invalid templates',()=>{
  const first = friendshipTemplate.questions[0]
  const bad = [
    null,[],{version:2},{...friendshipTemplate,answers:{activity:'walk'}},
    {...friendshipTemplate,profiles:[{name:'示例',answers:{}}]},
    {...friendshipTemplate,questions:[{...first,answer:'walk'}]},
    {...friendshipTemplate,questions:[{...first,id:'x.__proto__'}]},
    {...friendshipTemplate,questions:[{...first,target:['absent']}]},
    {...friendshipTemplate,questions:[first,first]}
  ]
  for (const template of bad) {
    assert.throws(()=>makeAgentPrompt(template))
    assert.throws(()=>encodeTemplate(template))
    assert.throws(()=>decodeTemplate(rawCode(template)))
  }
  const hidden = Object.defineProperty({...friendshipTemplate},'answers',{value:{}})
  assert.throws(()=>encodeTemplate(hidden))
  assert.throws(()=>makeAgentPrompt(hidden))
})

test('reject malformed, noncanonical, invalid UTF-8 and non-JSON codes',()=>{
  let source = JSON.stringify(datingTemplate)
  while (Buffer.byteLength(source)%3!==1) source += ' '
  const encoded = Buffer.from(source).toString('base64url')
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  assert.equal(encoded.length%4,2)
  const alias = encoded.slice(0,-1)+alphabet[alphabet.indexOf(encoded.at(-1))+1]
  assert.deepEqual(Buffer.from(alias,'base64url'),Buffer.from(encoded,'base64url'))
  const binary = Buffer.from(encoded,'base64url')
  binary[binary.indexOf(Buffer.from(datingTemplate.title))] = 255
  for (const bad of [null,123,{},'',encoded+'=',encoded+'\n','#'+encoded,'!','A',alias,
    binary.toString('base64url'),Buffer.from('not JSON').toString('base64url')]) {
    assert.throws(()=>decodeTemplate(bad),/模板链接/)
  }
})

test('12 KiB UTF-8 limit applies on both sides of the link, including normalized defaults',()=>{
  const t = {version:1,title:'示例',questions:[{
    ...friendshipTemplate.questions[0],options:Array.from({length:20},(_,i)=>({id:'a'+i,label:'字'.repeat(180)})),
    target:['a1']
  }]}
  const size = ()=>Buffer.byteLength(JSON.stringify(t))
  const limit = 12*1024
  t.description = ''
  for (const option of t.questions[0].options) {
    if (limit-size()<=1000) break
    option.label += '字'.repeat(100)
  }
  t.description = 'x'.repeat(limit-size())
  const full = encodeTemplate(t)
  assert.equal(full.length,16384)
  assert.deepEqual(decodeTemplate(full),t)
  t.description += 'x'
  assert.throws(()=>encodeTemplate(t),/12 KiB/)
  assert.throws(()=>decodeTemplate(rawCode(t)),/过长/)
  assert.throws(()=>decodeTemplate('a'.repeat(16385)),/过长/)
  const compact = {version:1,title:'短',questions:Array.from({length:30},(_,i)=>({
    type:'numerical',id:'q'+i,label:'x'.repeat(265),required:true,weight:1,target:{min:0}
  }))}
  assert.ok(rawCode(compact).length<16384)
  assert.throws(()=>decodeTemplate(rawCode(compact)),/12 KiB/)
})

test('the public schema documents the same branches, IDs and field limits',()=>{
  const schema = JSON.parse(readFileSync(new URL('../public/template.schema.json',import.meta.url),'utf8'))
  assert.equal(schema.properties.version.const,1)
  assert.equal(schema.properties.questions.maxItems,30)
  assert.equal(schema.additionalProperties,false)
  const d = schema.definitions
  assert.equal(d.numerical.properties.options.maxItems,30)
  assert.ok(!d.numerical.required.includes('options'))
  assert.ok(d.categorical.required.includes('options'))
  assert.equal(d.categorical.properties.target.uniqueItems,true)
  const ids = new RegExp(d.id.pattern,'u')
  const forbidden = new RegExp(d.id.not.pattern,'u')
  for (const id of ['q1','爱好.时段','a_b-C']) assert.ok(ids.test(id) && !forbidden.test(id))
  for (const id of ['.a','a..b','测试!','a.b.']) assert.ok(!ids.test(id))
  for (const name of [...Object.getOwnPropertyNames(Object.prototype),'prototype']) {
    assert.ok(forbidden.test('prefix.'+name+'.key'))
  }
})
