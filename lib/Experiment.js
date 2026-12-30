import { useId, useState } from 'react'
import { ArrowUpRight, ChevronDown, Check, Info, RefreshCw, RotateCcw } from 'lucide-react'
import { numberLabel, rateLabel } from './answers.mjs'
import { jointIds, summarize, threshold } from './experiment.mjs'
import { makeReport } from './report.mjs'
import { ChoiceChart } from './ChoiceFeedback'
import Footnote from './Footnote'
import s from './experiment.module.css'

const people = n => n > 0 && n < 1 ? '不到 1' : numberLabel(Math.round(n))
const short = n => String(n).padStart(2, '0')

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
  const summary = stats && summarize(stats)
  const count = stats?.joint?.questionCount ?? jointIds.length
  return <section className={s.summary} aria-label="概率实验">
    <div className={s.model} aria-live="polite" aria-atomic="true">
      {estimate && <Dots expected={estimate.expected}/>}
      <div>
        <span>独立模型 · {included.length} 项参与推算</span>
        {estimate ? <>
          <strong>{rateLabel(estimate.probability)}</strong>
          <b>每万人{estimate.expected>=1?'约 ':''}{people(estimate.expected)} 人</b>
        </> : <strong className={s.empty}>{checked?'暂无可用比例':'还没选条件'}</strong>}
      </div>
    </div>
    <details className={s.explain}>
      <summary><Info size={15}/>怎么算的？<ChevronDown size={15}/></summary>
      <p>假设各项互不影响，算一万人中有多少人同时符合选中的条件。比如两项各有 80% 和 60% 的人符合，两项都符合的约有 80% × 60% = 48%。</p>
      {personal && <p>答过的题默认勾选。这一栏算的是符合条件的人数，和你选了哪个选项是两回事。记不清或没有机会的题不参与推算。</p>}
      <p>每项收满 {threshold} 份能判断是否符合的回答后，优先用本站数据。样本不足时，默认借用三项调查做演示，分别对应好奇心、大学课程经历和情绪调节。其余参照可以逐项选用，也可以自己设比例。</p>
      <p>事后补救和前一题问的是同一件事，只算一次。日常回顾不参与推算。</p>
      {estimate && <ol>{estimate.steps.map((step,i) =>
        <li key={step.id}><span>{included[i].q.name} · {included[i].source}</span><b>× {rateLabel(step.rate)}</b><span>{people(step.expected)} 人</span></li>)}</ol>}
      <p>每个点代表 100 人。各项可能相关，研究对象也不同。结果只用于比较假设，不能推断真实人口比例。</p>
    </details>
    <div className={s.site}>
      <span>本站观察</span>
      <b>{stats && stats.versionProgress != null ? '新版答卷 '+numberLabel(stats.versionProgress)+' 份' :
        stats === false ? '暂时无法读取' : stats ? '已收到 '+numberLabel(stats.progress)+' 份' : '读取中…'}</b>
      <button onClick={refresh} aria-label="刷新本站统计" title="刷新本站统计"><RefreshCw size={14}/></button>
    </div>
    {summary && <p>{summary}</p>}
    {joint && <p>有 {joint.n} 份答卷能判断全部 {count} 项，其中 {joint.yes} 份同时符合（{rateLabel(joint.rate)}）。</p>}
    {stats && <details className={s.explain}>
      <summary>哪些回答算在内？<ChevronDown size={15}/></summary>
      <p>同选比例按选过这道题的答卷算，「记不清」也算一种选择。符合率只算能判断的回答。跳过的题两边都不计。每种比例各自满 {threshold} 份才公布。</p>
      {!joint && <p>目前有 {stats.joint?.n ?? 0} 份答卷能判断全部 {count} 项。满 {threshold} 份后公布同时符合的比例。</p>}
      <p>按自愿参与统计的答卷计数。手动删除已关联的答卷，统计也会扣回。{stats.progress > stats.versionProgress
        ? '另有 '+numberLabel(stats.progress - stats.versionProgress)+' 份旧版匿名统计，只记是否符合，无法追溯到具体答卷。'
        : '旧版只汇总了是否符合。'}沿用原题的符合率可以包含旧版汇总，同选比例只统计新版。</p>
    </details>}
  </section>
}

function Assumptions({ row, change, update }) {
  const { q, available, sample, ref, rate, specified, isProxy, included, source } = row
  const value = change?.draft ?? null
  if (!available) return null
  function setPercent(text) {
    if (text === '') { update({rate:null,draft:null}); return }
    const percent = Number(text)
    if (Number.isFinite(percent) && percent >= 0 && percent <= 100) update({rate:percent/100, checked:true,draft:text})
    else update({draft:text})
  }
  const invalid = value !== null && value !== '' && !(Number(value)>=0 && Number(value)<=100)
  const clear = () => update({rate:null, useReference:false,draft:null})
  return <div className={s.assumptions}>
    <div className={s.fact}>
      <b>{source}{rate!=null && ' '+rateLabel(rate)}</b>
      <span>{included?'已计入推算':'未计入推算'}</span>
    </div>
    {sample && <p>本站 {numberLabel(sample.n)} 份有效回答中有 {numberLabel(sample.yes)} 份符合（{rateLabel(sample.rate)}）。</p>}
    {ref && <p>{ref.detail} <a href={ref.url} target="_blank" rel="noopener noreferrer">{ref.source} ↗</a></p>}
    {isProxy && !change?.useReference && <button onClick={()=>update({useReference:true,checked:true})}>采用这项间接参照</button>}
    <div className={s.inputRow}>
      <label>我的假设
        <input type="number" inputMode="decimal" min="0" max="100" step="any" placeholder="—"
          aria-label={q.name+'的假设比例'} aria-invalid={invalid}
          value={value ?? (specified ? +(rate*100).toFixed(6) : '')} onChange={e=>setPercent(e.target.value)}/>%
      </label>
      {rate!=null && <input type="range" min="0" max="100" step=".1" aria-label={'调整'+q.name+'的比例'}
        aria-valuetext={rateLabel(rate)} value={rate*100} onChange={e=>setPercent(e.target.value)}/>}
      {(specified || change?.useReference || invalid) && <button onClick={clear}>恢复默认</button>}
    </div>
    {invalid && <p role="alert">请输入 0 到 100 之间的数字。</p>}
  </div>
}

function ReportRow({ row, personal, stats, article, edit, change, update }) {
  const [expanded, toggle] = useState(false)
  const detailId = useId()
  const { id, q, answer, answered, selected, item, label, match, n, available, included } = row
  const adjacent = q.id === 'repair'
  const answeredChoice = selected !== null && q.type !== 'route'
  const comparison = personal && answeredChoice
  const letter = answeredChoice ? 'ABCDEFGH'[selected] : ''
  const criterion = q.options?.flatMap((o,i)=>['observed','record'].includes(o.status)?['ABCDEFGH'[i]]:[]).join('、')
  return <article className={s.row} data-checked={row.checked} data-expanded={expanded}>
    <div className={s.rowHead}>
      <label className={s.checkbox}>
        <input type="checkbox" aria-label={q.name} disabled={personal && !answered} checked={row.checked} onChange={e=>{
          update({checked:e.target.checked,...(!personal && e.target.checked && row.isProxy ? { useReference:true } : {})})
          if (e.target.checked && available && row.rate==null) toggle(true)
        }}/>
      </label>
      <button className={s.toggle} onClick={()=>toggle(v=>!v)} aria-controls={detailId} aria-expanded={expanded}>
        <span className={s.prompt}>
          <strong>{q.title}</strong>
          {personal ? answered && <span>{letter && <em>{letter}</em>}{label}</span> :
            <span>{q.name} · {row.source}</span>}
        </span>
        <span className={s.number}>
          {comparison ? (match ? <><b>{rateLabel(match.rate)}</b><small>{numberLabel(match.count)} / {numberLabel(match.n)}</small></> :
            <><b>—</b><small>{stats && n<threshold ? n+' / '+threshold : stats==null?'读取中':'暂无数据'}</small></>) :
            personal ? <small>{answered?'旧版记录':'已跳过'}</small> :
            <><b>{row.rate==null?'—':rateLabel(row.rate)}</b><small>{included?'计入推算':'未计入'}</small></>}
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
        {(!personal || answeredChoice) && <ChoiceChart q={q} stats={stats} index={selected}/>}
        {criterion && (!personal || answered) && <p className={s.criterion}><Check size={14}/>本题以 {criterion} 为符合条件的选项。</p>}
        {!personal && <ul>{q.options.map((o,i)=><li key={i}>{'ABCDEFGH'[i]}　{o.label}</li>)}</ul>}
        {available && <Assumptions row={row} update={update} change={change}/>}
        <Footnote id={id} start={article} reveal/>
      </>}
    </div>
  </article>
}

export default function Experiment({answers, version, stats, refresh, articles, edit, children, heading, settings}) {
  const localSettings = useState({})
  const [changes, setChanges] = settings ?? localSettings
  const [tab, setTab] = useState('')
  const model = makeReport({ answers, version, stats, changes })
  const { groups, rows, checked, personal, answered, comparable } = model
  const update = (id, patch) => setChanges(prev=>({...prev, [id]:{...prev[id], ...patch}}))
  return <>
    <div className={s.top}>
      <h1>{heading || '一万人里，有几个人同时符合？'}</h1>
      {personal && <p>已答 {answered} / {rows.length} 题 · {comparable} 题可看同选比例</p>}
    </div>
    <div className={s.layout}>
      <div className={s.sidebar}>
        <Estimate model={model} stats={stats} refresh={refresh}/>
        {children}
      </div>
      <section className={s.questions} aria-label={personal?'逐题回答':'逐项选择条件'}>
        <nav className={s.tabs} aria-label="按主题查看">
          <button aria-pressed={tab===''} onClick={()=>setTab('')}>全部</button>
          {groups.map(g=><button key={g.name} aria-pressed={tab===g.name}
            onClick={()=>setTab(g.name===tab?'':g.name)}>{g.name}</button>)}
        </nav>
        <div className={s.head}>
          <b>已勾选 {checked} 项</b>
          <button onClick={()=>setChanges({})} disabled={!Object.keys(changes).length}><RotateCcw size={13}/>重置</button>
          <span>{personal?'本站同选':'单项比例'}</span>
        </div>
        {personal && comparable < model.comparableAnswers && <p className={s.caption}>每题满 {threshold} 份后显示同选比例</p>}
        {groups.filter(g=>!tab || tab===g.name).map(group=>
          <section className={s.group} key={group.name}>
            <h2>{group.name} <small>{short(group.rows.length)}</small></h2>
            {group.rows.map(row=><ReportRow key={row.id} row={row} personal={personal} stats={stats}
              article={articles?.[row.id]} edit={edit} change={changes[row.id]} update={patch=>update(row.id,patch)}/>)}
          </section>)}
      </section>
    </div>
  </>
}
