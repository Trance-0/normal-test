import test from 'node:test'
import assert from 'node:assert/strict'
import { nearestProfiles } from './neighbors.mjs'
import { rankProfiles } from './matching.mjs'

const category = {
  id:'food',type:'categorical',label:'菜品',weight:30,required:true,
  target:['a'],options:[{id:'a',label:'米饭'},{id:'b',label:'面食'},{id:'c',label:'甜点'}],
}
const quantity = {
  id:'hours',type:'numerical',label:'可用时间',weight:70,required:false,target:{min:0,max:10},
}
const model = (...questions)=>({version:1,title:'周末',questions})
const mixed = model(category,quantity)
const profile = (name,answers)=>({name,answers})
const hours = (...values)=>values.map((value,i)=>profile('答卷'+i,{hours:value}))
const numeric = (a,b,q=quantity)=>nearestProfiles(model(q),hours(a,b),0)[0]
const option = (id,range)=>({id,label:id,range})
const check = (actual,expected) => assert.ok(Number.isFinite(actual) && Math.abs(actual-expected)<1e-12,
  String(actual)+' vs '+expected)
function limits(result,lo,hi,minInclusive=true,maxInclusive=true) {
  check(result.minSimilarity,lo)
  check(result.maxSimilarity,hi)
  assert.equal(result.minInclusive,minInclusive)
  assert.equal(result.maxInclusive,maxInclusive)
}

test('mixed comparisons keep raw indices and duplicate names, independent of eligibility',()=>{
  const profiles = [profile('同名',{food:'a',hours:5}),profile('同名',{food:'b',hours:5}),
    profile('同名',{food:'b',hours:6}),profile('丙',{food:'c',hours:5})]
  const initial = structuredClone(profiles)
  const ranked = rankProfiles(mixed,profiles)
  assert.deepEqual(ranked.map(p=>p.status),['pass','fail','fail','fail'])
  const result = nearestProfiles(mixed,profiles,1)
  assert.deepEqual(result.map(r=>r.index),[2,0,3])
  assert.equal(result[0].name,'同名')
  assert.equal(result[0].coverage,1)
  assert.equal(result[0].compared,2)
  limits(result[0],.93,.93)
  limits(result[1],.7,.7)
  assert.equal(result[0].rows[0].scale,null)
  assert.deepEqual(result[0].rows[1].scale,{source:'template',min:0,max:10})
  assert.deepEqual(ranked,rankProfiles(mixed,profiles))
  assert.deepEqual(profiles,initial)
  const alternate = model({...category,required:false,target:['c']},{...quantity,required:true})
  assert.deepEqual(nearestProfiles(alternate,profiles,1),result)
})

test('missing responses widen bounds and break ties by weighted coverage before input order',()=>{
  const profiles = [profile('我',{food:'a',hours:5}),profile('缺答',{food:null,hours:5}),
    profile('完整',{food:'b',hours:5}),profile('完整二',{food:'c',hours:5}),
    profile('无交集',{}),profile('部分相同',{food:'a'})]
  const result = nearestProfiles(mixed,profiles,0)
  assert.deepEqual(result.map(p=>p.index),[2,3,1,5])
  limits(result[2],.7,1)
  limits(result[3],.3,1)
  check(result[2].coverage,.7)
  assert.equal(result[2].compared,1)
  assert.equal(result[2].rows[0].reason,'missing')
  limits(result[2].rows[0],0,1)
  assert.deepEqual(nearestProfiles(mixed,profiles,4),[])
  assert.deepEqual(nearestProfiles(mixed,[profile('甲',{food:'a'}),profile('乙',{hours:5})],0),[])
  const onlyDifferent = nearestProfiles(model(category,{...quantity,weight:0}),profiles,0)
  assert.deepEqual(onlyDifferent.map(p=>p.index),[5,2,3])
  limits(onlyDifferent[1],0,0)
})

test('template range takes precedence over observations, outlier gaps clip to zero',()=>{
  const q = {...quantity,target:{min:3,max:7},options:[
    option('a',{min:-5,max:0}),option('b',{min:10,max:15}),
  ]}
  const results = nearestProfiles(model(q),hours(1,6,1000,-1000),0)
  assert.deepEqual(results[0].rows[0].scale,{source:'template',min:-5,max:15})
  limits(results[0],.75,.75)
  limits(results[1],0,0)
  limits(results[2],0,0)
  limits(numeric(0,10),0,0)
  limits(numeric(0,0),1,1)
})

test('a shared sample scale uses all actual finite boundaries, never one pair or the retrieval limit',()=>{
  const q = {...quantity,target:{min:100}}
  const profiles = hours(10,13,-2,18)
  const result = nearestProfiles(model(q),profiles,0,1)[0]
  assert.equal(result.index,1)
  assert.deepEqual(result.rows[0].scale,{source:'sample',min:-2,max:18})
  limits(result,.85,.85)
  const open = {...quantity,target:{min:5},options:[option('few',{max:5})]}
  const sample = nearestProfiles(model(open),hours('few',6,10),0)
  assert.deepEqual(sample[0].rows[0].scale,{source:'sample',min:5,max:10})
  limits(sample[0],0,.8)
})

test('a missing scale remains unknown even for equal numeric answers, and zero weights are ignored',()=>{
  const q = {...quantity,target:{min:7}}
  assert.deepEqual(nearestProfiles(model(q),hours(4,4),0),[])
  const profiles = [profile('甲',{food:'a',hours:4}),profile('乙',{food:'a',hours:4})]
  const result = nearestProfiles(model(category,q),profiles,0)[0]
  assert.equal(result.rows[1].reason,'no-scale')
  assert.equal(result.rows[1].scale,null)
  limits(result.rows[1],0,1)
  limits(result,.3,1)
  check(result.coverage,.3)
  const only = nearestProfiles(model(category,{...q,weight:0}),profiles,0)[0]
  assert.deepEqual(only.rows.map(r=>r.id),['food'])
  limits(only,1,1)
  assert.deepEqual(nearestProfiles(model({...category,weight:0},{...q,weight:0}),profiles,0),[])
})

test('interval comparisons use extremal distances, not midpoints, and respect excluded endpoints',()=>{
  const q = {...quantity,options:[
    option('left',{min:0,max:3,maxInclusive:false}),
    option('center',{min:3,max:6}),
    option('right',{min:7,max:10,minInclusive:false,maxInclusive:false}),
  ]}
  for (const [a,b,lo,hi,lower,upper] of [
    ['left','center',.4,1,true,false],
    ['left',3,.7,1,true,false],
    ['left','left',.7,1,false,true],
    ['center','center',.7,1,true,true],
    [4,'center',.8,1,true,true],
    ['left','right',0,.6,false,false],
    ['center','right',.3,.9,false,false],
    [13,'left',0,0,true,true],
    ['right',8,.8,1,false,true],
  ]) {
    const result = numeric(a,b,q)
    limits(result,lo,hi,lower,upper)
    limits(result.rows[0],lo,hi,lower,upper)
    assert.deepEqual(result,numeric(b,a,q))
  }
})

test('unbounded or open intervals, complete uncertainty and equal far distances',()=>{
  const q = {...quantity,options:[option('less',{max:2,maxInclusive:false}),option('more',{min:5})]}
  limits(numeric('less','more',q),0,.7,true,false)
  limits(numeric('less',2,q),0,1,true,false)
  limits(numeric('more',5,q),0,1)
  limits(numeric('more','more',q),0,1)
  limits(numeric('more',-5,q),0,0)
  limits(numeric('less',12,q),0,0)
  limits(numeric('any','any',{...quantity,options:[option('any',{})]}),0,1)
  limits(numeric('half',5,{...quantity,options:[option('half',{min:1,max:9,minInclusive:false})]}),.6,1)
})

test('default k, excess k and non-comparable candidates preserve deterministic original indices',()=>{
  const profiles = hours(0,10,9,8,7,6,5,4,3,2,1)
  const result = nearestProfiles(mixed,profiles,0)
  assert.deepEqual(result.map(p=>p.index),[10,9,8,7,6])
  assert.deepEqual(nearestProfiles(mixed,profiles,0,2),result.slice(0,2))
  assert.equal(nearestProfiles(mixed,profiles,0,1000).length,10)
  assert.deepEqual(nearestProfiles(mixed,profiles.slice(0,1),0),[])
  for (const index of [-1,1.1,11,NaN,null,'0']) assert.throws(()=>nearestProfiles(mixed,profiles,index),/参照/)
  for (const k of [-1,0,1.1,Infinity,NaN,null,'1']) assert.throws(()=>nearestProfiles(mixed,profiles,1,k),/正整数/)
})

test('extreme finite endpoints and subnormal weights produce finite similarities and valid bounds',()=>{
  const big = Number.MAX_VALUE, tiny = Number.MIN_VALUE
  const q = {...quantity,weight:tiny,target:{min:-big,max:big}}
  limits(numeric(-big,big,q),0,0)
  limits(numeric(big,0,q),.5,.5)
  limits(numeric(-big,big),0,0)
  limits(numeric(tiny,0,{...q,target:{min:0,max:2*tiny}}),.5,.5)
  limits(numeric('huge',0,{...q,options:[option('huge',{min:-big,max:big})]}),.5,1)
  const fromSample = numeric(-big,big,{...quantity,target:{max:1}})
  assert.deepEqual(fromSample.rows[0].scale,{source:'sample',min:-big,max:big})
  limits(fromSample,0,0)
  const result = nearestProfiles(model({...category,weight:tiny},q),[
    profile('我',{food:'a',hours:0}),profile('乙',{food:'b',hours:big}),
  ],0)[0]
  limits(result,.25,.25)
  assert.equal(result.coverage,1)
  assert.deepEqual(JSON.parse(JSON.stringify(result)),result)
})

test('the same import guards apply before comparing, even for rows outside the retrieved set',()=>{
  const bad = value=>nearestProfiles(mixed,[...hours(1,2),value],0,1)
  for (const item of [
    profile('甲',{food:'x'}),profile('甲',{hours:Infinity}),profile('甲',{hours:'3'}),
    profile('甲',JSON.parse('{"__proto__":1}')),profile('甲',{other:1}),{name:'甲'},null,
  ]) assert.throws(()=>bad(item),/第 3 份答卷/)
  assert.throws(()=>nearestProfiles(model({...category,weight:-1}),[],0),/权重/)
  assert.throws(()=>nearestProfiles(mixed,Array(1001).fill(profile('甲',{})),0),/1000/)
  let reads = 0
  const unsafe = Object.defineProperty({},'hours',{enumerable:true,get(){reads++;return 1}})
  assert.throws(()=>bad(profile('甲',unsafe)),/普通数据/)
  assert.equal(reads,0)
})
