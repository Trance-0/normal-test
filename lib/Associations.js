import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { numberLabel } from './answers.mjs'
import { threshold } from './experiment.mjs'
import s from './associations.module.css'

function AssociationResult({ stats, left, right }) {
  if (stats == null) return <p>正在读取本站答卷…</p>
  if (!Array.isArray(stats.associations)) return <p>暂时无法读取关联数据。</p>
  const pair = stats.associations.find(item =>
    (item.left === left && item.right === right) || (item.left === right && item.right === left))
  const { n, v } = pair ?? { n:0 }
  if (!Number.isSafeInteger(n) || n < 0) return <p>暂时无法读取关联数据。</p>
  const count = '两题都能判断的答卷有 ' + numberLabel(n) + ' 份'
  if (n < threshold) return <p>{count}，还差 {threshold - n} 份才能估算关联强度。</p>
  if (v == null) return <p>{count}，但各选项的回答分布还不足以估算关联强度。</p>
  if (!Number.isFinite(v) || v < 0 || v > 1) return <p>暂时无法读取关联数据。</p>
  const value = v > 0 && v < .01 ? '< 0.01' : v < 1 && v > .99 ? '> 0.99' : v.toFixed(2)
  return <>
    <div className={s.strength}>关联强度<strong>{value}</strong></div>
    <div className={s.track} aria-hidden="true"><div style={{width:(v*100)+'%'}}/></div>
    <p>{count}。看两题的答案如何搭配，数值越接近 1，关联越强。0 表示没观察到关联，不能证明两题独立。</p>
    <p>经偏差校正的 Cramér’s V 没有正负之分，也不能用来衡量两个人有多像。</p>
  </>
}

export default function Associations({ stats, rows }) {
  const [left, setLeft] = useState(rows[0]?.id)
  const [right, setRight] = useState(rows[1]?.id)
  if (rows.length < 2) return null
  function picker(label, value, other, choose) {
    return <select aria-label={label} value={value} onChange={e=>choose(e.target.value)}>
      {rows.map(({id,q})=><option key={id} value={id} disabled={id===other}>{q.name}</option>)}
    </select>
  }
  return <details className={s.panel}>
    <summary>题目之间有关联吗？<ChevronDown size={16} aria-hidden="true"/></summary>
    <div className={s.pair}>
      {picker('比较的第一题', left, right, setLeft)}
      <span>和</span>
      {picker('比较的第二题', right, left, setRight)}
    </div>
    <div aria-live="polite" aria-atomic="true">
      <AssociationResult stats={stats} left={left} right={right}/>
    </div>
    <p>只看本站答卷。跳过、没机会等无法判断的回答不计入。</p>
  </details>
}
