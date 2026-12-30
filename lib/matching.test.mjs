import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatRange, matchProfile, rankProfiles, validateTemplate } from './matching.mjs'

const category = {
  id:'food',label:'想吃什么？',type:'categorical',required:false,weight:30,
  target:['a','面'],options:[{id:'a',label:'米饭'},{id:'面',label:'面食'},{id:'c',label:'汤'}],
}
const quantity = {
  id:'hours',label:'每周可用时间',type:'numerical',unit:'小时',required:true,weight:70,
  target:{min:3,max:5,maxInclusive:false},
}
const ranges = [
  {id:'short',label:'不足两小时',range:{max:2,maxInclusive:false}},
  {id:'some',label:'两三小时',range:{min:2,max:3}},
  {id:'mid',label:'超过三小时，不到五小时',range:{min:3,max:5,minInclusive:false,maxInclusive:false}},
  {id:'long',label:'至少五小时',range:{min:5}},
]
const template = (...questions) => ({version:1,title:'周末活动',questions})
const mixed = template(category,{...quantity,options:ranges})
const score = (id,status) => ({id,status,minScore:status==='pass'?100:0,maxScore:status==='fail'?0:100})
const rejects = (fn,pattern=/[\u3400-\u9fff]/u) =>
  assert.throws(fn,e=>e instanceof Error && pattern.test(e.message))

test('mixed templates normalize once without modifying or retaining input objects',()=>{
  const input = {...template(category,quantity),title:'  周末活动  ',description:'  简要说明  '}
  const before = structuredClone(input)
  const model = validateTemplate(input)
  assert.deepEqual(input,before)
  assert.equal(model.title,'周末活动')
  assert.equal(model.description,'简要说明')
  assert.deepEqual(model.questions[1],{...quantity,options:[],target:{...quantity.target,minInclusive:true}})
  assert.deepEqual(validateTemplate(model),model)
  assert.deepEqual(JSON.parse(JSON.stringify(model)),model)
  model.questions[0].options[0].label = '替换'
  model.questions[0].target.pop()
  assert.deepEqual(input,before)
  const numeric = validateTemplate(mixed).questions[1]
  assert.deepEqual(numeric.options[0].range,{min:null,max:2,minInclusive:false,maxInclusive:false})
  assert.deepEqual(numeric.options.at(-1).range,{min:5,max:null,minInclusive:true,maxInclusive:false})
})

test('one label can straddle a threshold even when the exact value would settle it',()=>{
  assert.deepEqual(matchProfile(mixed,{food:'面',hours:'some'}),{
    status:'unknown',minScore:30,maxScore:100,rows:[score('food','pass'),score('hours','unknown')],
  })
  assert.deepEqual(matchProfile(mixed,{food:'a',hours:3}),{
    status:'pass',minScore:100,maxScore:100,rows:[score('food','pass'),score('hours','pass')],
  })
  for (const [value,status] of [
    ['mid','pass'],['short','fail'],['long','fail'],[2.999,'fail'],[4.999,'pass'],[5,'fail'],
    [Number.MAX_VALUE,'fail'],[-Number.MAX_VALUE,'fail'],[null,'unknown'],
  ]) assert.equal(matchProfile(mixed,{hours:value}).status,status,String(value))
  assert.deepEqual(matchProfile(mixed),{
    status:'unknown',minScore:0,maxScore:100,rows:[score('food','unknown'),score('hours','unknown')],
  })
  assert.deepEqual(matchProfile(mixed,{hours:null,food:null}),matchProfile(mixed))
  assert.equal(matchProfile(template(quantity),{hours:4}).status,'pass')
})

test('interval containment respects all open and closed endpoints, including a single point',()=>{
  const classify = (target,range) => matchProfile(template({
    ...quantity,target,options:[{id:'x',label:'范围',range}],
  }),{hours:'x'}).status
  for (const left of [false,true]) for (const right of [false,true]) {
    const target = {min:0,max:1,minInclusive:left,maxInclusive:right}
    assert.equal(classify(target,{min:0,max:0}),left?'pass':'fail')
    assert.equal(classify(target,{min:1,max:1}),right?'pass':'fail')
    for (const a of [false,true]) for (const b of [false,true]) {
      assert.equal(classify(target,{min:0,max:1,minInclusive:a,maxInclusive:b}),
        (left||!a)&&(right||!b)?'pass':'unknown')
      assert.equal(classify(target,{min:-2,max:0,minInclusive:a,maxInclusive:b}),left&&b?'unknown':'fail')
      assert.equal(classify(target,{min:1,max:2,minInclusive:a,maxInclusive:b}),right&&a?'unknown':'fail')
    }
  }
  assert.equal(classify({min:3},{min:4}),'pass')
  assert.equal(classify({max:3},{max:3}),'pass')
  assert.equal(classify({min:3},{}),'unknown')
  assert.equal(classify({min:3,max:3},{min:2,max:4}),'unknown')
  assert.equal(classify({min:-1,max:1},{max:-1,maxInclusive:false}),'fail')
  assert.equal(classify({min:0,minInclusive:false},{min:Number.MIN_VALUE}),'pass')
})

test('overlap is rejected regardless of option order, disjoint ranges can touch or have gaps',()=>{
  const check = (a,b) => validateTemplate(template({...quantity,
    options:[{id:'a',label:'选项一',range:a},{id:'b',label:'选项二',range:b}]}))
  for (const [a,b] of [
    [{max:2},{min:2}],[{max:3},{min:2}], [{min:0,max:5},{min:3,max:3}],
    [{min:0,max:5},{min:0,max:5}], [{},{min:1}],
  ]) {
    rejects(()=>check(a,b),/重叠/)
    rejects(()=>check(b,a),/重叠/)
  }
  check({min:2},{max:2,maxInclusive:false})
  check({min:2,minInclusive:false},{max:2})
  check({min:3},{max:2})
})

test('required outcomes are independent of weights and a known failure dominates missing evidence',()=>{
  const hard = {...quantity,weight:0}
  const soft = {...category,weight:100}
  const self = template(hard,soft)
  assert.deepEqual(matchProfile(self,{food:'a',hours:1}),{
    status:'fail',minScore:100,maxScore:100,rows:[score('hours','fail'),score('food','pass')],
  })
  assert.equal(matchProfile(self,{hours:4,food:'c'}).status,'pass')
  assert.equal(matchProfile(self,{food:'a'}).status,'unknown')
  assert.equal(matchProfile(template(soft)).status,'pass')
  const both = template(hard,{...soft,required:true})
  assert.equal(matchProfile(both,{hours:1}).status,'fail')
  assert.equal(matchProfile(both,{food:'c'}).status,'fail')
  assert.deepEqual(matchProfile(template(hard)),{
    status:'unknown',minScore:0,maxScore:0,rows:[score('hours','unknown')],
  })
  for (const weight of [.25,Number.MIN_VALUE,100]) {
    const result = matchProfile(template({...hard,weight},{...soft,weight}),{food:'a'})
    assert.equal(result.minScore,50)
    assert.equal(result.maxScore,100)
  }
})

test('ranking groups by hard status then guaranteed score and keeps original order on ties',()=>{
  const model = template({...quantity,weight:0},category)
  const input = [
    {name:'失败高分',answers:{hours:0,food:'a'}},
    {name:'通过低分',answers:{hours:3,food:'c'}},
    {name:'待定低分',answers:{}},
    {name:'通过未答',answers:{hours:4}},
    {name:'通过高分',answers:{hours:4,food:'面'}},
    {name:'待定高分',answers:{hours:null,food:'a'}},
  ]
  const before = structuredClone(input)
  const sorted = rankProfiles(model,input)
  assert.deepEqual(sorted.map(r=>r.name),['通过高分','通过低分','通过未答','待定高分','待定低分','失败高分'])
  for (const item of sorted)
    assert.deepEqual(item,{name:item.name,answers:item.answers,...matchProfile(model,item.answers)})
  sorted[0].answers.hours = 100
  assert.deepEqual(input,before)
  assert.deepEqual(rankProfiles(model,[]),[])
})

test('precise formatting preserves open ends, negative limits and singletons',()=>{
  assert.equal(formatRange({min:1,max:2,maxInclusive:false}),'[1, 2)')
  assert.equal(formatRange({max:-1}),'(−∞, -1]')
  assert.equal(formatRange({min:0,max:null}),'[0, +∞)')
  assert.equal(formatRange({min:1,max:1}),'[1, 1]')
  assert.equal(formatRange({}),'(−∞, +∞)')
  rejects(()=>formatRange({min:'1'}))
})

test('invalid templates report plain-language errors, including malformed coordinates and options',()=>{
  for (const input of [
    null,{},[],1,'{}',new Date(),{...mixed,version:'1'},{...mixed,version:2},{...mixed,title:'  '},
    {...mixed,title:'a'.repeat(101)},{...mixed,description:'a'.repeat(1001)},{...mixed,description:2},
    {...mixed,x:0},template(),template(quantity,quantity),template(...Array(31).fill(category)),
  ]) rejects(()=>validateTemplate(input))
  for (const patch of [
    {type:'text'},{id:''},{id:'a b'},{id:'a'.repeat(65)},{label:' '},{label:'a'.repeat(301)},
    {weight:-1},{weight:100.1},{weight:Infinity},{weight:NaN},{weight:'10'},{required:0},{dummy:0},
    {options:[]},{options:null},{options:Array(31).fill(category.options[0])},
    {options:[{id:'a',label:'a',range:{min:0}}]}, {options:[{id:'a',label:''}]},
    {options:[...category.options,category.options[0]]},
    {target:'a'},{target:[]},{target:['a','a']},{target:['missing']},{target:[1]},
  ]) rejects(()=>validateTemplate(template({...category,...patch})))
  for (const target of [
    {},{min:null,max:null},{min:undefined,max:0},{min:'1'},{min:NaN},{max:Infinity},{min:1,max:-1},
    {min:1,max:1,maxInclusive:false},{min:1,max:1,minInclusive:false},{min:0,maxInclusive:0},
    {min:3,extra:0},null,[],{min:false},
  ]) rejects(()=>validateTemplate(template({...quantity,target})))
  for (const patch of [
    {options:null},{options:category.options},{unit:'x'.repeat(33)},
    {options:[{id:'a',label:'a',range:{min:0,max:0,minInclusive:false}}]},
  ]) rejects(()=>validateTemplate(template({...quantity,...patch})))
})

test('IDs, own fields and array entries are checked before reading untrusted values',()=>{
  for (const id of ['__proto__','prototype','constructor','toString','constructor.prototype.x','x.__proto__','..']) {
    rejects(()=>validateTemplate(template({...category,id})))
    rejects(()=>validateTemplate(template({...category,options:[{id,label:'a'}],target:[id]})))
  }
  const injected = JSON.parse('{"__proto__":{"unsafe":true}}')
  rejects(()=>validateTemplate({...mixed,...injected}))
  rejects(()=>matchProfile(mixed,injected))
  assert.equal({}.unsafe,undefined)
  let reads = 0
  const accessor = {enumerable:true,get(){reads++;return 'a'}}
  rejects(()=>validateTemplate(Object.defineProperty({...mixed},'title',accessor)))
  rejects(()=>matchProfile(mixed,Object.defineProperty({},'food',accessor)))
  rejects(()=>validateTemplate({...mixed,questions:Object.defineProperty([category],0,accessor)}))
  assert.equal(reads,0)
  rejects(()=>matchProfile(mixed,Object.create({food:'a'})))
  rejects(()=>validateTemplate({...mixed,questions:new Array(2)}))
  rejects(()=>validateTemplate({...mixed,questions:Object.assign([category],{name:'x'})}))
  const plain = Object.assign(Object.create(null),{food:'a'})
  assert.deepEqual(matchProfile(mixed,plain),matchProfile(mixed,{food:'a'}))
})

test('invalid answers and profiles are never silently treated as missing',()=>{
  rejects(()=>rankProfiles(mixed,[{name:'甲',answers:{}},{name:'乙',answers:{hours:'3'}}]),/第 2 份答卷的第 2 题/)
  for (const answers of [[],null,'a',{unknown:null},{food:1},{food:'x'},{food:undefined},{food:['a']},
    {hours:'3'},{hours:Infinity},{hours:NaN},{hours:{}},{hours:false}]) {
    rejects(()=>matchProfile(mixed,answers))
    rejects(()=>rankProfiles(mixed,[{name:'某人',answers}]))
  }
  for (const input of [{},null,[{}],[{name:' ',answers:{}}],[{name:'a'}],
    [{name:'a',answers:{},extra:1}],[{name:'a'.repeat(101),answers:{}}],new Array(1001)])
    rejects(()=>rankProfiles(mixed,input))
})

test('size limits accept the full advertised capacity, including locally reused option IDs',()=>{
  const options = Array.from({length:30},(_,i)=>({id:'opt'+i,label:'a'.repeat(300)}))
  const questions = Array.from({length:30},(_,i)=>({...category,id:'题.'+i,label:'a'.repeat(300),
    options,target:options.map(o=>o.id)}))
  const model = validateTemplate({...template(...questions),title:'x'.repeat(100),description:'x'.repeat(1000)})
  assert.equal(model.questions.length,30)
  assert.equal(model.questions[29].options.length,30)
  assert.equal(rankProfiles(model,Array(1000).fill({name:'某人',answers:{}})).length,1000)
})
