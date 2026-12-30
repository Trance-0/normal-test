import test from 'node:test'
import assert from 'node:assert/strict'
import { sections } from './answers.mjs'
import { makeReport } from './report.mjs'
import { routes, publicPath } from './routes.mjs'

test('static pages and topic tabs have unique canonical paths and shareable destinations',()=>{
  const paths = new Set(routes.map(route=>route.path))
  assert.equal(paths.size,routes.length)
  for (const required of ['/','/test','/info','/agreement','/records','/lab','/demo','/report','/records/report'])
    assert.ok(paths.has(required),required)
  for (const route of routes) {
    assert.equal(route.path,route.basePath+(route.tab?'/'+route.tab:''))
    assert.match(route.path,/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/)
    assert.ok(route.label.trim())
    const link = publicPath({...route,query:{key:'private'},hash:'#secret',answers:{trust:0}})
    assert.ok(paths.has(link),link)
    assert.doesNotMatch(link,/[?#]|private|secret|trust/)
    if (route.screen==='saved' || route.screen==='result') {
      assert.equal(link,route.tab?'/lab/'+route.tab:'/lab')
    } else assert.equal(link,route.path)
  }
})

test('every report version has one stable route per section and no personal data in the URL',()=>{
  const slugs = sections.map(s=>s.slug)
  for (const [screen,basePath] of [['lab','/lab'],['demo','/demo'],['result','/report'],['saved','/records/report']]) {
    const group = routes.filter(route=>route.screen===screen)
    assert.deepEqual(group.map(route=>route.tab).sort(),['',...slugs].sort())
    assert.ok(group.every(route=>route.basePath===basePath))
  }
  for (const version of [1,2,3]) {
    const model = makeReport({answers:{promise:{choice:0}},version})
    assert.deepEqual(model.groups.map(g=>g.slug),slugs)
    assert.equal(new Set(model.rows.map(r=>r.id)).size,model.entries.length)
    for (const group of model.groups) {
      const route = routes.find(r=>r.screen==='saved' && r.tab===group.slug)
      assert.equal(route.path,'/records/report/'+group.slug)
      assert.equal(publicPath(route),'/lab/'+group.slug)
      assert.ok(route.label.includes(group.name))
    }
  }
})
