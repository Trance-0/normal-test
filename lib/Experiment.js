import { useId, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, ChevronDown, Info, RefreshCw, RotateCcw } from 'lucide-react'
import { numberLabel, rateLabel } from './answers.mjs'
import { jointIds, summarize, threshold } from './experiment.mjs'
import { distributionFor, makeReport } from './report.mjs'
import { ChoiceChart } from './ChoiceFeedback'
import Associations from './Associations'
import Footnote from './Footnote'
import s from './experiment.module.css'

const people = n => n > 0 && n < 1 ? '不到 1' : numberLabel(Math.round(n))
const short = n => String(n).padStart(2, '0')
const letters = 'ABCDEFGH'

// A 10 × 10 grid remains legible at phone sizes. Fill the final dot partially.
function Dots({ expected }) {
  const key = useId().replace(/:/g, '')
  const n = expected / 100
  const rows = Math.floor(n / 10)
  return <svg viewBox="0 0 10 10" aria-hidden="true" className={s.dots}>
    <defs>
      {['#deded7','#4056de'].map((color,i) =>
        <pattern key={i} id={key+i} patternUnits="userSpaceOnUse" width="1" height="1">
          <circle cx=".5" cy=".5" r=".38" fill={color} />
        </pattern>)}
    </defs>
    <rect width="10" height="10" fill={'url(#'+key+'0)'} />
    <path d={'M0 0H10V'+rows+'H'+n%10+'v1H0Z'} fill={'url(#'+key+'1)'} />
  </svg>
}

function Estimate({ model, stats, refresh }) {
  const {estimate, checked, included, personal} = model
  const joint = stats?.data?.joint
  const summary = stats?.data && summarize(stats)
  const count = stats?.joint?.questionCount ?? jointIds.length
  return <section className={s.summary} aria-label="概率实验">
    <div className={s.model} aria-live="polite" aria-atomic="true">
      {estimate && <Dots expected={estimate.expected}/>}
      <div>
        <span>独立模型 · {included.length} 项参与推算</span>
        {estimate ? <>
          <strong>{rateLabel(estimate.probability)}</strong>
          <b>每万人{estimate.expected>=1?'约 ':''}{people(estimate.expected)} 人</b>
        </> : <strong className={s.empty}>{!checked?'还没选题目':personal?'暂无可用比例':'选答案或填写比例'}</strong>}
      </div>
    </div>
    <details className={s.explain}>
      <summary><Info size={15}/>怎么算的？<ChevronDown size={15}/></summary>
      {personal ? <p>答过的题默认勾选。每题按本站答卷中和你选了相同答案的比例推算。「事后补救」和上一问说的是同一件事，不再乘一次。</p> :
        <p>同一题选多项，满足任意一项就算。比如 A 占 30%，B 占 20%，勾选 A 和 B 就用 50%。</p>}
      <p>每题满 {threshold} 份回答后显示选项占比。可以手动填写比例替代。未勾选或没有比例的题不计入。</p>
      <p>假设各题相互独立，就能把比例相乘，例如 80% × 60% = 48%。这只是推算时的假设，即使两题的相关系数为零，也不能证明它们相互独立。</p>
      {estimate && <ol>{estimate.steps.map((step,i) =>
        <li key={step.id}><span>{included[i].q.name} · {included[i].source}</span><b>× {rateLabel(step.rate)}</b><span>{people(step.expected)} 人</span></li>)}</ol>}
      <p>每个点代表 100 人。结果只用于比较假设，不能推断真实人口比例。</p>
    </details>
    <div className={s.site}>
      <span>本站观察</span>
      <b>{stats && stats.versionProgress != null ? '已记录选项的答卷 '+numberLabel(stats.versionProgress)+' 份' :
        stats === false ? '暂时无法读取' : stats?.progress!=null ? '已收到 '+numberLabel(stats.progress)+' 份' : '读取中…'}</b>
      <button onClick={refresh} aria-label="刷新本站统计" title="刷新本站统计"><RefreshCw size={14}/></button>
    </div>
    {stats && <details className={s.explain}>
      <summary>本站统计说明<ChevronDown size={15}/></summary>
      <p>选项占比按自愿参与统计且回答了这道题的答卷计算。「记不清」也算一种选择，跳过不计。</p>
      <p>本站另按出题时的规则统计符合率。只统计能判断的回答，每项满 {threshold} 份才公布。这些数字不参与上面的推算。</p>
      {summary && <p>{summary}</p>}
      {joint ? <p>有 {joint.n} 份答卷能判断全部 {count} 项，其中 {joint.yes} 份同时符合（{rateLabel(joint.rate)}）。</p> :
        <p>目前有 {stats.joint?.n ?? 0} 份答卷能判断全部 {count} 项。满 {threshold} 份后公布同时符合的比例。</p>}
      {stats.progress > stats.versionProgress && <p>另有 {numberLabel(stats.progress - stats.versionProgress)} 份旧版答卷只记录了是否符合，未计入选项占比。</p>}
    </details>}
  </section>
}

function Options({ row, stats, update }) {
  const {q,options,n} = row
  const distribution = distributionFor(q,stats)
  function choose(index, checked) {
    const next = checked ? [...options,index].sort((a,b)=>a-b) : options.filter(i=>i!==index)
    update({options:next, checked:next.length>0, rate:null, draft:null})
  }
  return <fieldset className={s.options}>
    <legend>任选一项或多项</legend>
    {q.options.map(({label},i) => {
      const selected = options.includes(i)
      const share = distribution && distribution.counts[i]/distribution.n
      return <label key={i} data-selected={selected}>
        <input type="checkbox" checked={selected} onChange={e=>choose(i,e.target.checked)}/>
        <b>{letters[i]}</b>
        <span>{label}</span>
        {distribution && <em>{rateLabel(share)}</em>}
      </label>
    })}
    {!distribution && <small>{stats===false || n>=threshold ? '暂时无法读取选项占比。' :
      stats ? '已有 '+numberLabel(n)+' 份回答，满 '+threshold+' 份显示占比。' : '正在读取选项占比…'}</small>}
  </fieldset>
}

function Assumptions({ row, personal, change, update }) {
  const { q, sample, rate, specified, included, source } = row
  const value = change?.draft ?? null
  const errorId = useId()
  function setPercent(text) {
    const valid = text !== '' && Number(text)>=0 && Number(text)<=100
    update({rate:valid ? Number(text)/100 : null, draft:text || null,
      ...(valid && {checked:true})})
  }
  const invalid = value !== null && value !== '' && !(Number(value)>=0 && Number(value)<=100)
  const clear = () => update({rate:null,draft:null})
  return <div className={s.assumptions}>
    <div className={s.fact} aria-live="polite" aria-atomic="true">
      <b>{source}{rate!=null && ' '+rateLabel(rate)}</b>
      <span>{included?'已计入推算':'未计入推算'}</span>
    </div>
    {!personal && sample && <p>本站 {numberLabel(sample.n)} 份回答中，{numberLabel(sample.yes)} 份选了 {row.options.map(i=>letters[i]).join(' 或 ')}（{rateLabel(sample.rate)}）。</p>}
    <div className={s.inputRow}>
      <label>我的假设
        <input type="number" inputMode="decimal" min="0" max="100" step="any" placeholder="—"
          aria-label={q.name+'的假设比例（%）'} aria-invalid={invalid} aria-describedby={invalid ? errorId : undefined}
          value={value ?? (specified ? +(rate*100).toFixed(6) : '')} onChange={e=>setPercent(e.target.value)}/>%
      </label>
      {rate!=null && <input type="range" min="0" max="100" step=".1" aria-label={'调整'+q.name+'的比例'}
        aria-valuetext={rateLabel(rate)} value={rate*100} onChange={e=>setPercent(e.target.value)}/>}
      {(specified || invalid) && <button type="button" onClick={clear}>清除假设</button>}
    </div>
    {invalid && <p id={errorId} role="alert">请输入 0 到 100 之间的数字。</p>}
  </div>
}

function ReportRow({ row, personal, stats, article, edit, change, update }) {
  const [expanded, toggle] = useState(false)
  const detailId = useId()
  const { id, q, answer, answered, selected, item, label, match, n, available, included } = row
  const adjacent = q.id === 'repair'
  const answeredChoice = selected !== null && q.type !== 'route'
  const comparison = personal && row.comparable
  const letter = answeredChoice ? letters[selected] : ''
  const choices = !personal && row.options.map(i=>letters[i]).join(' 或 ')
  return <article className={s.row} data-checked={row.checked} data-expanded={expanded}>
    <div className={s.rowHead}>
      <label className={s.checkbox}>
        <input type="checkbox" aria-label={q.name} aria-controls={detailId} disabled={personal && !answered} checked={row.checked} onChange={e=>{
          update({checked:e.target.checked})
          if (e.target.checked && (!personal || (available && row.rate==null))) toggle(true)
        }}/>
      </label>
      <button className={s.toggle} onClick={()=>toggle(v=>!v)} aria-controls={detailId} aria-expanded={expanded}>
        <span className={s.prompt}>
          <strong>{q.title}</strong>
          {personal ? answered && <span>{letter && <em>{letter}</em>}{label}</span> :
            <span>{q.name}{choices && ' · '+choices}{row.rate!=null && ' · '+row.source}</span>}
        </span>
        <span className={s.number}>
          {comparison ? (match ? <><b>{rateLabel(match.rate)}</b><small>{numberLabel(match.count)} / {numberLabel(match.n)}</small></> :
            <><b>—</b><small>{stats && n<threshold ? n+' / '+threshold : stats==null?'读取中':'暂无数据'}</small></>) :
            personal ? <small>{answered?'旧版记录':'已跳过'}</small> :
            <><b>{row.rate==null?'—':rateLabel(row.rate)}</b><small>{included?'计入推算':!row.checked?'未计入':choices?'待设比例':'待选择'}</small></>}
        </span>
        <ChevronDown size={16} aria-hidden="true"/>
      </button>
    </div>
    <div id={detailId} className={s.detail} hidden={!expanded}>
      {expanded && <>
        <div className={s.detailHeader}>
          <strong>{q.name}</strong>
          {edit && <button onClick={()=>edit(q.id)}>回到这道题<ArrowUpRight size={15}/></button>}
        </div>
        <p>{q.hint}</p>
        {personal && answered && item.status!=='unscored' && <p className={s.finding}>{item.detail}</p>}
        {answer?.note && <p className={s.note}>{answer.note}</p>}
        {adjacent && <p>只在有过这段经历的人中统计。它和上一问说的是同一件事，不再乘一次。</p>}
        {q.type==='reflection' && !answer?.note && <p>只记录这一次的行动，不评价恢复能力。</p>}
        {comparison && !match && <p>{stats===false || n>=threshold?'暂时无法读取选项分布。':stats ? '已有 '+n+' 份回答，还差 '+(threshold-n)+' 份公布选项分布。' : '正在读取选项分布…'}</p>}
        {match && <p>选 {letter} 的有 {numberLabel(match.count)} 份，占本站这题 {numberLabel(match.n)} 份回答的 {rateLabel(match.rate)}。</p>}
        {comparison && <ChoiceChart q={q} stats={stats} index={selected}/>}
        {!personal && <Options row={row} stats={stats} update={update}/>}
        {available && <Assumptions row={row} personal={personal} update={update} change={change}/>}
        <Footnote id={id} start={article} reveal/>
      </>}
    </div>
  </article>
}

export default function Experiment({answers, version, stats, refresh, articles, edit, children, heading, settings, tab='', basePath='/lab'}) {
  const localSettings = useState({})
  const [changes, setChanges] = settings ?? localSettings
  const model = makeReport({ answers, version, stats, changes })
  const { groups, rows, checked, personal, answered, comparable } = model
  const canReset = checked>0 || rows.some(row => (!personal && row.options.length) || row.specified || changes[row.id]?.draft != null)
  const update = (id, patch) => setChanges(prev=>({...prev, [id]:{...prev[id], ...patch}}))
  return <>
    <div className={s.top}>
      <h1>{heading || '一万人里，有几个人同时符合？'}</h1>
      {personal ? <p>已答 {answered} / {rows.length} 题 · {comparable} 题可看同选比例</p> :
        <p>展开题目选答案，同一题可多选。也可以直接填写比例。</p>}
    </div>
    <div className={s.layout}>
      <div className={s.sidebar}>
        <Estimate model={model} stats={stats} refresh={refresh}/>
        {!personal && <Associations stats={stats} rows={rows}/>}
        {children}
      </div>
      <section className={s.questions} aria-label={personal?'逐题回答':'逐项选择条件'}>
        <nav className={s.tabs} aria-label="按主题查看">
          <Link href={basePath} scroll={false} aria-current={!tab?'page':undefined}>全部</Link>
          {groups.map(group=><Link key={group.slug} href={basePath+'/'+group.slug} scroll={false}
            aria-current={tab===group.slug?'page':undefined}>{group.name}</Link>)}
        </nav>
        <div className={s.head}>
          <b>已勾选 {checked} 项</b>
          <button type="button" onClick={()=>setChanges({cleared:true})} disabled={!canReset}><RotateCcw size={13}/>重置</button>
          {!canReset && (!personal || answered>0) && <button type="button" onClick={()=>setChanges({})}>全选</button>}
          <span>{personal?'本站同选':'单项比例'}</span>
        </div>
        {personal && comparable < model.comparableAnswers && <p className={s.caption}>每题满 {threshold} 份后显示同选比例</p>}
        {groups.filter(g=>!tab || tab===g.slug).map(group=>
          <section className={s.group} key={group.slug}>
            <h2>{group.name} <small>{short(group.rows.length)}</small></h2>
            {group.rows.map(row=><ReportRow key={row.id} row={row} personal={personal} stats={stats}
              article={articles?.[row.id]} edit={edit} change={changes[row.id]} update={patch=>update(row.id,patch)}/>)}
          </section>)}
      </section>
    </div>
  </>
}
