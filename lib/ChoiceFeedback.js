import { ChartNoAxesColumn } from 'lucide-react'
import { choiceOf, sameChoice, rateLabel, optionsOf } from './answers.mjs'
import { threshold } from './experiment.mjs'
import { distributionFor } from './report.mjs'
import s from './normal.module.css'

export { distributionFor }
export function ChoiceChart({ q, stats, index }) {
  const data = distributionFor(q,stats)
  if (!data) return null
  return <div className={s.choiceChart} aria-label="本站选项分布">
    {optionsOf(q).map((label,i) => <div key={i} data-picked={i===index}>
      <span>{q.type !== 'route' && 'ABCDEFGH'[i]+'　'}{label}</span>
      <b>{rateLabel(data.counts[i]/data.n)}</b>
      <i><i style={{width:100*data.counts[i]/data.n+'%'}}/></i>
    </div>)}
  </div>
}
export default function ChoiceFeedback({q, answer, stats, refresh}) {
  const index = choiceOf(q,answer)
  if (index == null) return null
  const match = sameChoice(distributionFor(q, stats), index)
  const n = stats?.choiceTotals?.[q.id] || 0
  return <div className={s.answerShare} aria-live="polite" aria-atomic="true">
    <ChartNoAxesColumn size={17}/>
    {match ? <span>本站 <b>{rateLabel(match.rate)}</b> 的答卷和你选得一样 <small>（{match.count}/{match.n}）</small></span> :
      stats === false || n >= threshold ? <button onClick={refresh}>统计暂时不可用，重试</button> :
      stats ? <span>本站这题已收 {n} 份回答，满 {threshold} 份显示占比</span> : <span>正在读取本站统计…</span>}
  </div>
}
