import { useEffect, useId, useState } from 'react'
import { conditions, projection, summarize, threshold } from './experiment.mjs'
import { references } from './references.mjs'
import s from './experiment.module.css'

const format = n => n === 0 ? '0' : n < .01 ? '<0.01' : n.toLocaleString('zh-CN', {maximumFractionDigits: 2})
const people = n => n > 0 && n < 1 ? '不到 1' : format(Math.round(n))
const percent = rate => format(rate * 100) + '%'

// A square of 100 × 100 dots. Each additional row accounts for 1%.
function Dots({ expected }) {
  const key = useId().replace(/:/g, '')
  const n = Math.round(expected)
  const rows = Math.floor(n / 100)
  return <svg viewBox="0 0 100 100" aria-hidden="true" className={s.dots}>
    <defs>
      {['#deded7','#4056de'].map((color,i) =>
        <pattern key={i} id={key+i} patternUnits="userSpaceOnUse" width="1" height="1">
          <circle cx=".5" cy=".5" r=".39" fill={color} />
        </pattern>)}
    </defs>
    <rect width="100" height="100" fill={'url(#'+key+'0)'} />
    <path d={'M0 0H100V'+rows+'H'+n%100+'v1H0Z'} fill={'url(#'+key+'1)'} />
  </svg>
}

function useStatistics() {
  const [stats, setStats] = useState(null)
  const [version, refresh] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const update = () => refresh(n => n+1)
    window.addEventListener('normal:stats', update)
    fetch('/api/stats', { cache: 'no-store', signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error()
        return response.json()
      })
      .then(result => { if (!controller.signal.aborted) setStats(result) })
      .catch(() => { if (!controller.signal.aborted) setStats(false) })
    return () => {
      controller.abort()
      window.removeEventListener('normal:stats', update)
    }
  }, [version])
  return [stats, () => refresh(n => n+1)]
}

export default function Experiment() {
  const [stats, refresh] = useStatistics()
  const [custom, setCustom] = useState({})
  const data = stats?.data || {}
  const rows = conditions.map(q => {
    const ref = references[q.id]
    const sample = data[q.id]
    const change = custom[q.id]
    const rate = change?.rate ?? sample?.rate ?? ref?.rate
    const enabled = change?.enabled ?? Boolean(sample || ref?.enabled)
    const source = change?.rate != null ? '我的假设' : sample ? '本站观察' : ref?.enabled ? '文献参照' : ref ? '间接参照' : '待设定'
    return { ...q, ref, sample, rate, enabled, source }
  })
  const active = rows.filter(q => q.enabled)
  const rates = Object.fromEntries(active.map(q => [q.id,q.rate]))
  const { expected, probability, steps } = projection(rates, active.map(q => q.id))
  const after = Object.fromEntries(steps.map(step => [step.id, step.expected]))
  const joint = data.joint
  const update = (id, patch) => setCustom(prev => ({...prev,[id]:{...prev[id],...patch}}))
  return <section className={s.lab} aria-label="概率实验">
    <div className={s.result}>
      <div className={s.grid}>
        <Dots expected={expected} />
        <div aria-live="polite">
          <div className={s.label}>独立模型 · 已选 {active.length}/{rows.length} 项</div>
          <div className={s.percent}>{percent(probability)}</div>
          <strong>{expected > 0 && expected < 1 ? '每万人不到 1 人' : '每万人约 ' + people(expected) + ' 人'}</strong>
        </div>
      </div>
      <p>假设各项互不影响。不同研究的人群和题目各有差异，推算结果不能代表真实人口比例。</p>
      <details>
        <summary>怎么算？</summary>
        <p>样本或行为差异较大的研究标为「间接参照」，默认不计入。单项收满 {threshold} 份有效回答后，改用本站观察。</p>
        <p>假如每 100 人里有 80 人符合第一项，另一项有 60% 的人符合。假设这 80 人中也有 60% 符合第二项，两项都符合的就有 80 × 60% = 48 人。</p>
        <p>例如，Pew 调查中，为兴趣读过资料的人，也算在参加过学习活动的人里。两项有关联时，直接相乘可能高估或低估人数。图中每个点代表一人，蓝点数量四舍五入。</p>
      </details>
      <div className={s.header}>
        <h3>本站观察</h3>
        <button type="button" onClick={refresh} title="刷新本站统计" aria-label="刷新本站统计">↻</button>
      </div>
      {stats ? <>
        <p>{summarize(stats) || ('已收到 ' + stats.progress + ' 份匿名答卷。每项收满 ' + threshold + ' 份有效回答后公布比例。')}</p>
        {joint ? <p>全部 {rows.length} 项都有记录的 {joint.n} 份答卷中，<b>{joint.yes} 份全都符合（{percent(joint.rate)}）</b>。</p>
          : <p>全部 {rows.length} 项都有记录的答卷满 {threshold} 份后，公布同时符合的比例。</p>}
        <details>
          <summary>哪些回答会计入？</summary>
          <p>只统计自愿参与的答卷。跳过、缺少机会或无法判断的题目不计入该项分母。每项样本可能不同，样本量按答卷计算，同一人可能多次参与。</p>
        </details>
      </> : <p>{stats === false ? '暂时无法读取本站统计。' : '正在读取统计…'}</p>}
    </div>
    <div className={s.controls}>
      <div className={s.header}>
        <h3>逐项加入条件</h3><span className={s.live}>预计 {people(expected)} 人</span>
        <button type="button" onClick={() => setCustom({})} disabled={!Object.keys(custom).length}>重置</button>
      </div>
      <div className={s.legend}><span>条件与来源</span><span>单项比例</span><span>剩余人数</span></div>
      {rows.map(({ id, name, enabled, rate, source, ref, sample, title }) =>
        <div key={id} className={s.item}>
          <div className={s.row}>
            <label>
              <input type="checkbox" checked={enabled} onChange={e =>
                update(id, {enabled:e.target.checked, ...(rate == null ? {rate:.5} : {})})} />
              {name}
            </label>
            <input type="range" min="0" max="100" step="0.1" value={(rate ?? .5) * 100}
              aria-label={name+'的假设比例'} aria-valuetext={rate == null ? '待设定' : percent(rate)}
              onChange={e => update(id, {enabled:true,rate:Number(e.target.value)/100})}
              className={enabled ? '' : s.inactive} />
            <span>{rate == null ? '—' : percent(rate)}</span>
            <b>{enabled ? people(after[id]) : '—'}</b>
          </div>
          <details>
            <summary>{source}</summary>
            <p>{title}</p>
            {sample && <p>本站有 {sample.yes}/{sample.n} 份符合（{percent(sample.rate)}）。</p>}
            {ref ? <p>{ref.detail} <a href={ref.url} target="_blank" rel="noreferrer">{ref.source} ↗</a></p>
              : !sample && <p>暂无合适的研究参照。勾选时从 50% 开始，可拖动调整。</p>}
            {custom[id]?.rate != null && <button type="button" onClick={() => update(id,{rate:undefined,enabled:undefined})}>恢复默认</button>}
          </details>
        </div>)}
    </div>
  </section>
}
