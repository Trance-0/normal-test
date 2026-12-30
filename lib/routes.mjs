import { sections } from './answers.mjs'

const views = [
  ['home', '/', '人类观察室'],
  ['test', '/test', '开始测试'],
  ['lab', '/lab', '概率实验', true],
  ['demo', '/demo', '示例报告', true],
  ['result', '/report', '我的报告', true],
  ['saved', '/records/report', '历史答卷', true],
  ['history', '/records', '我的记录'],
  ['info', '/info', '测试说明'],
  ['agreement', '/agreement', '用户协议'],
  ['templates', '/templates', '问卷模板'],
]

export const routes = views.flatMap(([screen, basePath, label, grouped]) => {
  const main = { screen, basePath, label, path:basePath, tab:'' }
  const tabs = screen === 'templates' ? [
    { slug:'edit', name:'编辑' }, { slug:'json', name:'AI 与 JSON' },
    { slug:'answer', name:'试答' }, { slug:'filter', name:'批量筛选' },
  ] : sections
  return grouped || screen === 'templates' ? [main, ...tabs.map(({slug, name}) => ({
    ...main, tab:slug, path:basePath+'/'+slug, label:name+' · '+label,
  }))] : [main]
})

// The share link contains only a public route. Never forward an incoming
// query or fragment, an answer, a saved record identifier or a derived key.
export function publicPath(route) {
  if (route.screen === 'saved' || route.screen === 'result')
    return '/lab' + (route.tab ? '/' + route.tab : '')
  return route.path
}
