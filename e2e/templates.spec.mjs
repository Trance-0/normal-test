import { test, expect } from '@playwright/test'
import { datingTemplate, friendshipTemplate } from '../lib/templates.mjs'

// Fail closed. The template pages work from their fragment and in-memory drafts.
const failures = new WeakMap()
test.beforeEach(async({page,context})=>{
  const calls = []
  failures.set(page,calls)
  page.on('pageerror',error=>calls.push(error.message))
  await context.route('**/api/**',route=>{
    calls.push(route.request().method()+' '+new URL(route.request().url()).pathname)
    return route.abort()
  })
  // Keep concurrent tests independent and never write to the user's clipboard.
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{
      writeText:async text=>{ window.copiedTemplateText = text }
    }})
  })
})
test.afterEach(async({page})=>{
  expect(failures.get(page),'模板操作不应调用服务器 API 或出现未处理的页面错误').toEqual([])
})

const button = (scope,name)=>scope.getByRole('button',{name,exact:true})
const tab = (page,name)=>page.getByRole('navigation',{name:'模板工具'}).getByRole('link',{name,exact:true})
const field = (page,name)=>page.getByRole('textbox',{name,exact:true})
const limit = (page,name)=>page.getByRole('spinbutton',{name:'目标范围的'+name})
async function copied(page,action) {
  await page.evaluate(()=>{ window.copiedTemplateText = null })
  await button(page,action).click()
  await expect.poll(()=>page.evaluate(()=>window.copiedTemplateText)).toBeTruthy()
  return page.evaluate(()=>window.copiedTemplateText)
}

test('编辑身高条件，试答区间和精确值，保留多份资料并按新目标重算',async({page})=>{
  await page.goto('/templates')
  const card = page.getByRole('article').filter({hasText:datingTemplate.title})
  await card.getByRole('link',{name:'编辑模板'}).click()
  await field(page,'模板标题').fill('周末见面条件')
  await page.getByRole('checkbox',{name:'硬条件',exact:true}).check()
  await tab(page,'试答').click()
  await expect(page.getByRole('heading',{name:'周末见面条件'})).toBeVisible()

  const height = page.getByRole('region',{name:'身高',exact:true})
  const band = height.getByRole('button',{name:/180 及以上/})
  const exact = field(page,'身高的准确值')
  await band.click()
  await expect(height).toContainText('待确认')
  await expect(height).toContainText('只有一部分符合')
  await exact.fill('185.01')
  await expect(height).toContainText('不符合')
  await exact.fill('185')
  await expect(band).toHaveAttribute('aria-pressed','false')
  await expect(height.getByText('通过',{exact:true})).toBeVisible()
  await button(page,'本科').click()
  await field(page,'过去一年的税前个人收入的准确值').fill('15')
  await field(page,'昵称').fill('样本甲')
  await button(page,'加入筛选').click()
  await button(page,'填写下一份').click()
  await expect(exact).toHaveValue('')
  await exact.fill('180')
  await button(page,'硕士').click()
  await field(page,'过去一年的税前个人收入的准确值').fill('18')
  await field(page,'昵称').fill('样本乙')
  await tab(page,'批量筛选').click()
  await button(page,'加入筛选').click()
  await expect(button(page,'通过 2')).toBeVisible()
  const list = field(page,'批量资料 JSON')
  const saved = JSON.parse(await list.inputValue())
  expect(saved).toEqual([
    {name:'样本甲',answers:{height:185,education:'bachelor',income:15}},
    {name:'样本乙',answers:{height:180,education:'master',income:18}}
  ])

  await tab(page,'编辑').click()
  await limit(page,'上限').fill('180')
  await tab(page,'批量筛选').click()
  await expect(button(page,'通过 1')).toBeVisible()
  await expect(button(page,'不符合 1')).toBeVisible()
  expect(JSON.parse(await list.inputValue())).toEqual(saved)
  await button(page,'不符合 1').click()
  await expect(page.getByText('样本甲',{exact:true})).toBeVisible()
  await expect(page.getByText('样本乙',{exact:true})).toHaveCount(0)
  await expect(page.getByText('身高 · 185 厘米',{exact:true})).toBeVisible()
})

test('AI 提示词和分享链接只包含模板，可重新导入代码块内的 JSON',async({page})=>{
  await page.goto('/templates/answer#weekend')
  await expect(page.getByRole('heading',{name:friendshipTemplate.title})).toBeVisible()
  await button(page,'公园散步').click()
  await field(page,'一次活动想玩多久？的准确值').fill('73.25')
  await field(page,'昵称').fill('仅在本机的昵称')
  await button(page,'加入筛选').click()
  await tab(page,'AI 与 JSON').click()
  const prompt = await copied(page,'复制提示词')
  expect(prompt).toContain(JSON.stringify(friendshipTemplate,null,2))
  expect(prompt).not.toMatch(/仅在本机的昵称|73\.25|"answers"/)

  const editor = field(page,'模板 JSON')
  const next = JSON.parse(await editor.inputValue())
  next.title = '周末打球 · 修改后'
  next.questions[0].target = ['ball']
  await editor.fill('```json\n'+JSON.stringify(next)+'\n```')
  await button(page,'应用模板').first().click()
  await expect(field(page,'模板标题')).toHaveValue(next.title)
  await tab(page,'批量筛选').click()
  await expect(button(page,'不符合 1')).toBeVisible()
  await expect(field(page,'批量资料 JSON')).toHaveValue(/仅在本机的昵称/)

  const share = new URL(await copied(page,'分享'))
  expect(share.origin).toBe(new URL(page.url()).origin)
  expect(share.pathname).toBe('/templates/filter')
  expect(share.search).toBe('')
  expect(share.hash).toMatch(/^#[A-Za-z0-9_-]+$/)
  expect(JSON.parse(Buffer.from(share.hash.slice(1),'base64url').toString('utf8'))).toEqual(next)
  await page.goto('/templates')
  await page.goto(share.pathname+share.hash)
  await expect(page.getByRole('heading',{name:next.title})).toBeVisible()
  await button(page,'我的资料').click()
  await expect(field(page,'批量资料 JSON')).toHaveValue('')
})

test('拒绝损坏链接和夹带作答的模板，可回到模板列表',async({page})=>{
  const injected = Buffer.from(JSON.stringify({...datingTemplate,answers:{height:180}})).toString('base64url')
  for (const code of ['broken!',injected]) {
    await page.goto('/templates/answer#'+code)
    const alert = page.getByRole('alert').filter({hasText:'重新选模板'})
    await expect(alert).toBeVisible()
    await expect(field(page,'身高的准确值')).toHaveCount(0)
    await alert.getByRole('link',{name:'重新选模板'}).click()
    await expect(page.getByRole('heading',{name:'从一份模板开始'})).toBeVisible()
  }
})

test('近邻比较保留区间，不会把相似度当成硬条件分数',async({page})=>{
  await page.goto('/templates/filter#weekend')
  await expect(page.getByRole('heading',{name:friendshipTemplate.title})).toBeVisible()
  await button(page,'我的资料').click()
  const records = [
    {name:'甲',answers:{activity:'walk',time:'afternoon',duration:60}},
    {name:'乙',answers:{activity:'walk',time:'afternoon',duration:75}},
    {name:'丙',answers:{activity:'movie',time:'evening',duration:60}},
    {name:'丁',answers:{activity:'walk',time:'afternoon',duration:'band3'}},
  ]
  await field(page,'批量资料 JSON').fill(JSON.stringify(records))
  const compare = page.locator('details').filter({hasText:'找相近资料'})
  await compare.locator('summary').first().click()
  await compare.getByRole('combobox',{name:'参照'}).selectOption('甲')
  await compare.getByRole('combobox',{name:'最多显示'}).selectOption('1')
  await expect(compare).toContainText('乙 · 3 题可比')
  await expect(compare).toContainText('95%')
  await compare.getByRole('combobox',{name:'最多显示'}).selectOption('3')
  await expect(compare).toContainText('丁 · 3 题可比')
  await expect(compare).toContainText('100%]')
  await expect(compare).toContainText('丙 · 3 题可比')
  await expect(button(page,'不符合 1')).toBeVisible()
  await button(page,'通过 3').click()
  await expect(compare).not.toContainText('丙 · 3 题可比')
  await tab(page,'编辑').click()
  await field(page,'模板标题').fill('换个名字')
  await tab(page,'批量筛选').click()
  await expect(button(page,'通过 3')).toBeVisible()
  await page.getByRole('link',{name:'了解详情'}).click()
  await expect(page).toHaveURL('/agreement')
  await button(page,'返回').click()
  await expect(button(page,'通过 3')).toBeVisible()
})

test('窄屏模板列表、编辑、试答、筛选和 JSON 页面无横向溢出',async({page})=>{
  await page.setViewportSize({width:320,height:740})
  const fits = async label=>{
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth),{
      message:label+'超出视口宽度'
    }).toBeLessThanOrEqual(0)
  }
  await page.goto('/templates')
  await expect(page.getByRole('heading',{name:'从一份模板开始'})).toBeVisible()
  await fits('模板列表')
  await page.getByRole('article').filter({hasText:datingTemplate.title}).getByRole('link',{name:'编辑模板'}).click()
  await field(page,'模板标题').fill('LongTitle'.repeat(10))
  await fits('模板编辑')
  await tab(page,'试答').click()
  await expect(field(page,'身高的准确值')).toBeVisible()
  await fits('试答')
  await tab(page,'批量筛选').click()
  await page.getByText('示例甲',{exact:true}).click()
  await fits('筛选')
  await tab(page,'AI 与 JSON').click()
  await expect(field(page,'模板 JSON')).toBeVisible()
  await fits('AI 与 JSON')
})
