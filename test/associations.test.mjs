import test from 'node:test'
import assert from 'node:assert/strict'
import { correctedV, pairedChoices, publishedAssociations } from '../server/associations.mjs'
import { v3Rules } from '../server/db.mjs'

const ballot = {rules:v3Rules,core:Object.keys(v3Rules).filter(id=>id!=='repair').sort()}
function check(counts,expected) {
  const actual = correctedV(counts)
  assert.equal(typeof actual,'number')
  assert.ok(Math.abs(actual-expected)<1e-12,actual+' vs '+expected)
}
const cell = (i,j,total,topic='correct',other_topic='hobby') =>
  ({topic,other_topic,option_index:i,other_index:j,total:String(total)})

test('option pairs retain distinct valid choices with the same outcome but skip follow-ups and unknowns',()=>{
  assert.deepEqual(pairedChoices({
    correct:2,education:3,repair:0,promise:0,regulate:2,hobby:1,improve:4,welcome:3,
    route:0,solve:1,setback:1,unknown:3,
  },ballot),{correct:2,promise:0,regulate:2,hobby:1,welcome:3})
  assert.deepEqual(pairedChoices({},ballot),{})
})

test('corrected Cramér V uses both dimension corrections, including rectangular tables',()=>{
  // Pearson chi-squared = 50/3, 9 and 45 respectively. Exact squared
  // corrected results below are computed independently as rational numbers.
  check([[30,20],[10,40]],Math.sqrt(31/196))
  check([[20,10],[10,20],[10,20]],Math.sqrt(69/880))
  check([[20,10,10],[10,20,20]],Math.sqrt(69/880))
  check([[20,5,5],[5,20,5],[5,5,20]],Math.sqrt(27/116))
  check([[30,20,0],[0,0,0],[10,40,0]],Math.sqrt(31/196))
  check([[20,20],[20,20]],0)
  check([[21,19],[19,21]],0)
  check([[25,0],[0,25]],1)
})

test('joint sample, variation and every expected cell gate publication independently',()=>{
  for (const counts of [
    [],[[]],[[24,0],[0,25]],[[80,20]],[[80,0],[20,0]],[[40,10],[0,0]],
    [[9,0],[16,25]],[[40,10],[9,1]],[[1,59],[5,5]],[[0,0],[0,0]],
    [[50,0],[0,-1]],[[30,20],[30,NaN]],[[20,10],[40]],[[20,10],[40,.5]],
  ]) assert.equal(correctedV(counts),null,JSON.stringify(counts))
  // Margins 10,40 and 25,25 imply expected counts 5,5,20,20.
  check([[10,0],[15,25]],Math.sqrt((.25-1/49)/(1-1/49)))
})

test('public pair summaries include only rounded V and joint n, with absent cells taken as zero',()=>{
  const rows = [
    cell(0,0,30),cell(0,1,20),cell(1,0,10),cell(1,1,40),
    cell(0,0,25,'inquiry','welcome'),cell(2,2,25,'inquiry','welcome'),
    cell(1,2,49,'group','hobby'),cell(0,1,99,'hobby','value'),
    cell(0,0,400,'correct','solve'),cell(0,1,100,'correct','repair'),
    cell(3,1,400),cell(1,3,99),cell(0,5,200),cell(0,0,99,'correct','correct'),
  ]
  assert.deepEqual(publishedAssociations(rows.reverse(),ballot),[
    {left:'correct',right:'hobby',n:100,v:.4},
    {left:'group',right:'hobby',n:49,v:null},
    {left:'hobby',right:'value',n:99,v:null},
    {left:'inquiry',right:'welcome',n:50,v:1},
  ])
  assert.deepEqual(publishedAssociations([],ballot),[])
  for (const cells of [[cell(0,1,9),cell(0,1,100)],[cell(0,0,-1)],[cell(0,0,Number.MAX_SAFE_INTEGER),cell(1,1,1)]])
    assert.throws(()=>publishedAssociations(cells,ballot))
})
