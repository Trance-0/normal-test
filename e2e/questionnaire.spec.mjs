import { test as base, expect } from '@playwright/test'
import { activeQuestions } from '../lib/model.mjs'

const mainQuestions = activeQuestions({})
const stats = {
  progress:100, versionProgress:100, joint:{n:0,questionCount:17}, data:{},
  choices:{
    correct:{n:100,counts:[40,20,25,15]},
    hobby:{n:100,counts:[15,30,35,20]},
  },
  choiceTotals:{correct:100,hobby:100},
  associations:[],
}

// No request to an application API can fall through to the server. Every test
// except the explicit save/delete flow also fails on unexpected record access.
const test = base.extend({
  api:[async ({page,baseURL},use) => {
    const origin = new URL(baseURL).origin
    expect(origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    const api = {allowRecords:false,writes:[]}
    const unexpected = []
    let record
    await page.route('**/*',async route=>{
      const req = route.request()
      const url = new URL(req.url())
      if (url.origin !== origin) return route.abort()
      if (!url.pathname.startsWith('/api/')) return route.continue()
      const call = req.method()+' '+url.pathname
      if (call==='GET /api/stats' && !url.search) return route.fulfill({json:stats})
      if (api.allowRecords) {
        if (req.method()!=='GET') api.writes.push({call,body:req.postDataJSON()})
        if (call==='POST /api/record') {
          record = {created:new Date().toISOString(),expires:new Date(Date.now()+30*86400000).toISOString(),
            linked:false,payload:req.postDataJSON().payload}
          return route.fulfill({status:201,json:{created:record.created,expires:record.expires,linked:false}})
        }
        if (record && call==='POST /api/contribute') {
          record.linked = true
          return route.fulfill({json:{counted:true}})
        }
        if (record && call==='GET /api/record') {
          const {payload,...meta} = record
          return route.fulfill({json:url.searchParams.has('meta')?meta:record})
        }
        if (record?.linked && call==='DELETE /api/record') {
          record = null
          return route.fulfill({status:204,headers:{'X-Record-Deletion':'withdrawn'}})
        }
      }
      unexpected.push(call)
      return route.fulfill({status:403})
    })
    await use(api)
    expect(unexpected).toEqual([])
  },{auto:true}],
})

const button = (scope,name) => scope.getByRole('button',{name,exact:true})
const region = (page,name) => page.getByRole('region',{name,exact:true})
const question = (page,name) => page.getByRole('article').filter({
  has:page.getByRole('checkbox',{name,exact:true}),
})
const tabs = page => page.getByRole('navigation',{name:'按主题查看'})
const estimate = page => region(page,'概率实验').locator('[aria-live="polite"]')

async function finishTwo(page) {
  await page.goto('/')
  await page.getByRole('link',{name:'开始测试'}).click()
  await expect(page).toHaveURL('/test')
  const choices = page.getByRole('group',{name:'选择一个最符合的选项'})
  for (const [i,q] of mainQuestions.entries()) {
    await expect(page.getByRole('heading',{level:1})).toHaveText(q.title)
    if (i<2) {
      await choices.getByRole('button').nth(i).click()
      await expect(page.getByText(/的答卷和你选得一样/)).toContainText(i===0?'40%':'30%')
      await button(page,'下一题').click()
    } else {
      await button(page,i===mainQuestions.length-1?'跳过，查看报告':'跳过').click()
    }
  }
  await expect(page).toHaveURL('/report')
  await expect(page.getByRole('heading',{name:'你的观察报告'})).toBeVisible()
}

test('首页和概率实验：只勾题目，选项留空，同题相加，跨题相乘',async ({page})=>{
  await page.goto('/')
  await expect(page.getByRole('heading',{level:1})).toContainText('正常人')
  await expect(page.getByRole('link',{name:/源码/})).toHaveAttribute('href',/^https:\/\/github\.com\//)
  await page.getByRole('main').getByRole('link',{name:/概率实验/}).click()
  await expect(page).toHaveURL('/lab')
  const list = region(page,'逐项选择条件')
  const mainChecks = list.locator('input[type=checkbox][aria-controls]:checked')
  await expect(mainChecks).toHaveCount(17)
  await expect(list.getByText('待选择',{exact:true})).toHaveCount(17)
  await expect(estimate(page)).toContainText('0 项参与推算')
  await expect(estimate(page)).toContainText('选答案或填写比例')
  const hobby = question(page,'自主探索')
  const correct = question(page,'主动纠错')
  await hobby.getByRole('button',{expanded:false}).click()
  await correct.getByRole('button',{expanded:false}).click()
  await expect(list.getByRole('group',{name:'任选一项或多项'})).toHaveCount(2)
  await expect(list.locator('fieldset input:checked')).toHaveCount(0)
  const options = correct.getByRole('group').getByRole('checkbox')
  await options.nth(0).check()
  await options.nth(1).check()
  await expect(estimate(page)).toContainText('60%')
  await hobby.getByRole('group').getByRole('checkbox').nth(1).check()
  await expect(estimate(page)).toContainText('18%')
  await correct.getByRole('spinbutton').fill('80')
  await expect(estimate(page)).toContainText('24%')
  await button(correct,'清除假设').click()
  await expect(estimate(page)).toContainText('18%')
  const include = correct.getByRole('checkbox',{name:'主动纠错',exact:true})
  await include.uncheck()
  await expect(estimate(page)).toContainText('30%')
  await include.check()
  await expect(estimate(page)).toContainText('18%')
  await button(list,'重置').click()
  await expect(mainChecks).toHaveCount(0)
  await expect(list.locator('fieldset input:checked')).toHaveCount(0)
  await expect(estimate(page)).toContainText('还没选题目')
  await button(list,'全选').click()
  await expect(mainChecks).toHaveCount(17)
  await expect(list.getByText('待选择',{exact:true})).toHaveCount(17)
  await expect(estimate(page)).toContainText('0 项参与推算')
})

test('窄屏主题链接可直接打开，刷新、返回和前进跟随地址',async ({page})=>{
  await page.setViewportSize({width:360,height:780})
  await page.goto('/lab/learning')
  await expect(region(page,'概率实验')).toContainText('100 份')
  const learning = tabs(page).getByRole('link',{name:'兴趣与学习'})
  const reasoning = tabs(page).getByRole('link',{name:'判断与推理'})
  await expect(learning).toHaveAttribute('aria-current','page')
  await reasoning.click()
  await expect(page).toHaveURL('/lab/reasoning')
  await expect(question(page,'条件概率')).toBeVisible()
  await page.reload()
  await expect(reasoning).toHaveAttribute('aria-current','page')
  await expect(question(page,'自主探索')).toHaveCount(0)
  await expect(question(page,'条件概率')).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.goBack()
  await expect(page).toHaveURL('/lab/learning')
  await expect(learning).toHaveAttribute('aria-current','page')
  await page.goForward()
  await expect(reasoning).toHaveAttribute('aria-current','page')
  await button(page,'菜单').click()
  await page.getByRole('link',{name:'用户协议'}).click()
  await expect(page).toHaveURL('/agreement')
  await expect(page.getByRole('heading',{name:'用户协议'})).toBeVisible()
})

test('随机示例可重抽，重抽重置推算且示例不能保存',async ({page})=>{
  await page.goto('/')
  await page.getByRole('link',{name:'示例报告'}).click()
  await expect(page).toHaveURL('/demo')
  const list = region(page,'逐题回答')
  await expect(page.getByRole('heading',{name:/示例报告.*随机作答/})).toBeVisible()
  // The follow-up may or may not be present. Never require two draws to differ.
  await expect(list.getByText(/^已勾选 1[78] 项$/)).toBeVisible()
  await button(list,'重置').click()
  await expect(list.getByText('已勾选 0 项')).toBeVisible()
  await button(page,'换一份').click()
  await expect(list.getByText(/^已勾选 1[78] 项$/)).toBeVisible()
  await expect(estimate(page)).toContainText('2 项参与推算')
  await expect(region(page,'保存与统计')).toHaveCount(0)
})

test('个人报告只预选已答题，分享和阅读协议都不会提交答卷',async ({page,baseURL})=>{
  // Keep copies local to this page even when several CI workers share a desktop.
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{ window.lastCopy=value }}})
  })
  await finishTwo(page)
  const list = region(page,'逐题回答')
  await expect(list.getByText('已勾选 2 项')).toBeVisible()
  await expect(list.getByRole('checkbox',{checked:true})).toHaveCount(2)
  await expect(list.getByRole('checkbox',{disabled:true})).toHaveCount(15)
  for (const [name,rate] of [['主动纠错','40%'],['自主探索','30%']]) {
    const row = question(page,name)
    await expect(row.getByRole('checkbox')).toBeChecked()
    await expect(row.getByRole('button')).toContainText(rate)
  }
  await expect(estimate(page)).toContainText('12%')
  await tabs(page).getByRole('link',{name:'兴趣与学习'}).click()
  await expect(page).toHaveURL('/report/learning')
  await button(page,'分享').click()
  await expect.poll(()=>page.evaluate(()=>window.lastCopy)).toBe(new URL('/lab/learning',baseURL).href)
  const panel = region(page,'保存与统计')
  await expect(panel.getByRole('checkbox',{checked:true})).toHaveCount(2)
  await panel.getByRole('checkbox',{name:/保存这份答卷/}).uncheck()
  await expect(panel).toContainText('提交后无法撤回')
  await panel.getByRole('checkbox',{name:/参与匿名统计/}).uncheck()
  await expect(button(panel,'确认')).toBeDisabled()
  await button(panel,'用户协议').click()
  await expect(page).toHaveURL('/agreement')
  await expect(page.getByRole('main')).toContainText('只参与统计，提交后无法撤回')
  await button(page,'返回').click()
  await expect(page).toHaveURL('/report/learning')
  await expect(panel.getByRole('checkbox',{checked:true})).toHaveCount(0)
  await expect(estimate(page)).toContainText('12%')
})

test('确认后才加密保存，删除关联答卷时提交原选项撤回',async ({page,api})=>{
  await finishTwo(page)
  const panel = region(page,'保存与统计')
  api.allowRecords = true
  await button(panel,'保存并参与统计').click()
  await expect(panel).toContainText('已计入匿名统计')
  expect(api.writes.map(w=>w.call)).toEqual(['POST /api/record','POST /api/contribute'])
  expect(Object.keys(api.writes[0].body).sort()).toEqual(['commitment','payload'])
  expect(api.writes[1].body.picks).toEqual({correct:0,hobby:1})
  await button(panel,'我的记录').click()
  await expect(page).toHaveURL('/records')
  const history = region(page,'管理答卷')
  await expect(history).toContainText('已关联统计')
  await button(history,'删除记录').click()
  await button(history,'取消').click()
  expect(api.writes).toHaveLength(2)
  await button(history,'删除记录').click()
  await button(history,'永久删除').click()
  await expect(history).toContainText('关联的统计也已撤回')
  await expect(history).toContainText('这个浏览器里没有保存的密钥')
  expect(api.writes.slice(2)).toEqual([{call:'DELETE /api/record',body:{picks:{correct:0,hobby:1}}}])
})
