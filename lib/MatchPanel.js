import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Copy, Download, FileUp, Plus, RotateCcw } from 'lucide-react'
import { formatRange, matchProfile, rankProfiles, validateTemplate } from './matching.mjs'
import { nearestProfiles } from './neighbors.mjs'
import s from './matchPanel.module.css'

const statuses = { pass:'通过', unknown:'待确认', fail:'不符合' }
const pageSize = 20

function score({ minScore, maxScore }) {
  if (minScore === maxScore) return +minScore.toFixed(1) + ' 分'
  return Math.floor(minScore*10)/10 + '–' + Math.ceil(maxScore*10)/10 + ' 分'
}

function targetText(q) {
  if (q.type === 'categorical') return q.options.filter(o=>q.target.includes(o.id)).map(o=>o.label).join(' 或 ')
  return formatRange(q.target) + (q.unit ? ' ' + q.unit : '')
}

function answerText(q, value) {
  if (value == null) return '未作答'
  if (typeof value === 'number') return value + (q.unit ? ' ' + q.unit : '')
  const option = q.options.find(o=>o.id===value)
  return option.label + (option.range ? ' ' + formatRange(option.range) + (q.unit ? ' ' + q.unit : '') : '')
}

function Status({ value }) {
  return <span className={s.badge} data-state={value}>{statuses[value]}</span>
}

function Reason({ q, row, value, compact=false }) {
  const partial = row.status==='unknown' && value != null
  return <div className={s.reason}>
    <Status value={row.status}/>
    <span>
      {!compact && <>{answerText(q,value)} · </>}
      {compact && value == null && '未作答 · '}
      {partial && '所选区间只有一部分符合 · '}
      目标为 {targetText(q)}
    </span>
  </div>
}

function parseNumber(raw) {
  const text = raw.trim()
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return null
  const number = Number(text)
  return Number.isFinite(number) ? number : null
}

function Question({ q, number, row, value, text, onChange }) {
  const invalid = text.trim() !== '' && value == null
  return <section className={s.question} aria-label={q.label}>
    <div className={s.meta}>
      <b>{String(number).padStart(2,'0')}</b>
      {q.required && <strong>硬条件</strong>}
      {q.weight>0 && <span>权重 {q.weight}</span>}
      {(value!=null || text!=='') && <button type="button" onClick={()=>onChange(null)}>清除</button>}
    </div>
    <h3>{q.label}</h3>
    {q.options.length>0 && <div className={s.choices}>
      {q.options.map(option=><button type="button" key={option.id} aria-pressed={value===option.id}
        onClick={()=>onChange(value===option.id ? null : option.id)}>
        <span>{option.label}</span>
        {option.range && <small>{formatRange(option.range)} {q.unit}</small>}
      </button>)}
    </div>}
    {q.type==='numerical' && <label className={s.exact}>
      {q.options.length>0 ? '或填准确值' : '准确值'}
      <input type="text" inputMode="decimal" autoComplete="off" value={text} aria-invalid={invalid}
        aria-label={q.label+'的准确值'} onChange={e=>onChange(parseNumber(e.target.value),e.target.value)}/>
      {q.unit}
    </label>}
    {invalid && <p className={s.error} role="alert">请输入有效数字。</p>}
    <Reason q={q} row={row} value={value} compact/>
  </section>
}

function uniqueName(name, names) {
  if (!names.has(name)) return name
  for (let i=2; ; i++) {
    const suffix = '（'+i+'）'
    const prefix = name.slice(0,100-suffix.length).replace(/[\uD800-\uDBFF]$/,'')
    const candidate = prefix + suffix
    if (!names.has(candidate)) return candidate
  }
}

function Intake({ current, filter=false }) {
  const {name,setName,added,blocked,answered,invalid,append,profile,count,clear} = current
  const [copied,setCopied] = useState(null)
  const data = JSON.stringify([profile],null,2)
  async function copy() {
    try {
      await navigator.clipboard.writeText(data)
      setCopied({data,manual:false})
    } catch {
      setCopied({data,manual:true})
    }
  }
  if (filter && (!answered || invalid || added)) return null
  return <div className={s.intake}>
    {added ? <div className={s.line}>
      <p role="status">已加入「{profile.name}」· 共 {count} 份</p>
      <button type="button" onClick={clear}>填写下一份</button>
    </div> : <>
      {filter && <b>本次作答 · {answered} 题</b>}
      <div className={s.copy}>
        <input placeholder="昵称（选填）" aria-label={filter?'本次作答的昵称':'昵称'} value={name} maxLength={100} autoComplete="off"
          onChange={e=>setName(e.target.value)}/>
        <button type="button" className={s.append} disabled={!answered || invalid || !!blocked} onClick={append}>
          <Plus size={15}/>加入筛选
        </button>
      </div>
      {answered>0 && blocked && <p className={s.error}>{blocked}</p>}
      {name.trim() && profile.name!==name.trim() && !blocked && <p>已有同名资料，将使用「{profile.name}」。</p>}
    </>}
    {!filter && <>
      <div className={s.line}>
        <p>只在本页处理，不自动上传。</p>
        <button type="button" disabled={!answered || invalid} onClick={copy}><Copy size={14}/>
          {copied?.data===data && !copied.manual?'已复制':'复制 JSON'}
        </button>
      </div>
      {copied?.data===data && copied.manual && <textarea aria-label="手动复制资料" readOnly value={data} onFocus={e=>e.target.select()}/>}
    </>}
  </div>
}

function AnswerPanel({ template, current }) {
  const { questions } = template
  const { name,entries,profile:{answers},answered,change,clear } = current
  const result = matchProfile(template,answers)
  const required = result.rows.filter((row,i)=>questions[i].required)
  const pending = required.filter(row=>row.status==='unknown').length
  const failed = required.filter(row=>row.status==='fail').length
  const weighted = questions.some(q=>q.weight>0)
  return <div className={s.layout}>
    <aside className={s.summary}>
      <div className={s.line}>
        <b>已答 {answered} / {questions.length}</b>
        {!current.added && <button type="button" disabled={!Object.keys(entries).length && !name} onClick={clear}><RotateCcw size={14}/>清空本份</button>}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <div className={s.result}>
          {required.length ? <>硬条件 <Status value={result.status}/></> : '无硬条件'}
          {weighted && <strong aria-label={'加权得分 '+score(result)}>{score(result)}</strong>}
        </div>
        {required.length>0 && <p>通过 {required.length-failed-pending} 项 · 待确认 {pending} 项 · 不符合 {failed} 项</p>}
      </div>
      <details className={s.more}>
        <summary>怎么看结果？<ChevronDown size={15}/></summary>
        {required.length>0 && <p>硬条件有一项不符合就无法通过。没回答或所选区间只部分符合时，该项待确认。</p>}
        <p>{weighted ? '按符合项占总权重的比例计分，满分 100。分数区间从只算已符合项，到待确认项也全部符合。' : '所有题的权重都为零，不计算分数。'}</p>
        {questions.some(q=>q.type==='numerical') && <p>方括号包含端点，圆括号不包含。例如 [3, 5) 包含 3，不含 5。</p>}
      </details>
      <Intake current={current}/>
    </aside>
    <div className={s.stack}>
      {questions.map((q,i)=><Question key={q.id} q={q} number={i+1} row={result.rows[i]}
        value={answers[q.id]} text={entries[q.id]?.text ?? ''} onChange={(value,text)=>change(q.id,value,text)}/>)}
    </div>
  </div>
}

// Keep examples separate from the editable list, including during imports.
// Let the same matching rules choose example values at open or closed endpoints.
function examples(template) {
  const profiles = ['示例甲','示例乙','示例丙'].map(name=>({name,answers:{}}))
  for (const q of template.questions) {
    const candidates = q.options.map(option=>option.id)
    if (q.type==='numerical') {
      const { min,max } = q.target
      if (min!=null && max!=null) candidates.push(min/2 + max/2)
      for (const x of [min,max]) {
        if (x==null) continue
        const step = Math.max(1,Math.abs(x)*Number.EPSILON)
        candidates.push(...[x,x-step,x+step].filter(Number.isFinite))
      }
    }
    const values = {}
    const trials = candidates.map(value=>({name:'示例',answers:{[q.id]:value}}))
    for (const result of rankProfiles({...template,questions:[q]},trials)) {
      values[result.rows[0].status] ??= result.answers[q.id]
    }
    profiles[0].answers[q.id] = values.pass ?? null
    profiles[1].answers[q.id] = values.unknown ?? (q.required ? null : values.pass ?? null)
    profiles[2].answers[q.id] = values.fail ?? values.pass ?? null
  }
  return profiles
}

function similarityText({ minSimilarity:low,maxSimilarity:high,minInclusive,maxInclusive }) {
  if (low===high) return +(100*low).toFixed(1)+'%'
  const min = Math.floor(1000*low)/10
  const max = Math.ceil(1000*high)/10
  return (minInclusive?'[':'(')+min+'%, '+max+'%'+(maxInclusive?']':')')
}

function Neighbors({ template, profiles }) {
  const [open,setOpen] = useState(false)
  const [reference,choose] = useState('')
  const [limit,setLimit] = useState(5)
  const index = Math.max(0,profiles.findIndex(p=>p.name===reference))
  const neighbors = useMemo(()=>open ? nearestProfiles(template,
    profiles.map(({name,answers})=>({name,answers})),index,limit) : [],[open,profiles,index,template,limit])
  const referenceProfile = profiles[index]
  return <details className={s.neighbors} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>找相近资料<ChevronDown size={16}/></summary>
    {open && <>
      <div className={s.compare}>
        <label>参照
          <select value={referenceProfile.name} onChange={e=>choose(e.target.value)}>
            {profiles.map(p=><option key={p.name} value={p.name}>{p.name}</option>)}
          </select>
        </label>
        <label>最多显示
          <select value={limit} onChange={e=>setLimit(Number(e.target.value))}>
            {[1,3,5,10,20].map(n=><option key={n} value={n}>{n} 份</option>)}
          </select>
        </label>
      </div>
      {!neighbors.length && <p>没有可比较的回答。请检查两份资料是否回答了同一道有权重的题。</p>}
      {neighbors.map(item=><details key={item.name} className={s.neighbor}>
        <summary><span>{item.name} · {item.compared} 题可比</span><b>{similarityText(item)}</b><ChevronDown size={14}/></summary>
        {item.rows.map(row=>{
          const q = template.questions.find(q=>q.id===row.id)
          return <div key={row.id} className={s.detail}>
            <b>{q.label}</b><small>{row.reason==='missing'?'有一方没回答':row.reason==='no-scale'?'数值跨度未知':similarityText(row)}</small>
            <p>{answerText(q,referenceProfile.answers[q.id])}　和　{answerText(q,profiles[item.index].answers[q.id])}</p>
            {row.scale && !row.reason && <p>以{row.scale.source==='sample'?'本组资料':'模板'}中的 {row.scale.min} 到 {row.scale.max} {q.unit} 作为比较范围。</p>}
          </div>
        })}
      </details>)}
      <details className={s.more}>
        <summary>相似度怎么算？<ChevronDown size={14}/></summary>
        <p>在当前分组里找最接近的几份资料（k 近邻）。按相似度下限从高到低排，平分时优先比较能对照的题目权重。</p>
        <p>分类选项相同记 100%，不同记 0%。数值相差越多，相似度越低。比如比较范围是 160 到 185 厘米，相差 5 厘米就得 1 − 5 ÷ 25 = 80%。差距达到整个跨度就记 0%。</p>
        <p>比较范围取本题目标和选项里最小与最大的有限端点。凑不出两个不同端点时，参考本组资料。区间作答会给出上下限，圆括号不含端点。缺答或跨度未知时，这题可能是 0% 到 100%。</p>
        <p>各题按权重合并。相似度和是否通过硬条件分别计算。</p>
      </details>
    </>}
  </details>
}

function Profiles({ template, profiles }) {
  const [filter,setFilter] = useState('all')
  const [limit,setLimit] = useState(pageSize)
  const { questions } = template
  const weighted = questions.some(q=>q.weight>0)
  const required = questions.some(q=>q.required)
  const visible = filter==='all' ? profiles : profiles.filter(p=>p.status===filter)
  return <div className={s.stack}>
    <div className={s.filters} role="group" aria-label="按硬条件筛选">
      {Object.entries({all:'全部',...statuses}).map(([key,label])=>
        <button type="button" key={key} aria-pressed={filter===key}
          onClick={()=>{setFilter(key);setLimit(pageSize)}}>
          {label} {key==='all'?profiles.length:profiles.filter(p=>p.status===key).length}
        </button>)}
    </div>
    <p className={s.hint}>{required?'按硬条件分组。':'没有硬条件，所有资料都通过。'}{weighted?'组内按最低可能得分从高到低排列。':'权重均为零，组内保留原顺序。'}</p>
    {weighted && visible.length>1 && <Neighbors template={template} profiles={visible}/>}
    {!visible.length && <p className={s.empty}>这一组暂无资料</p>}
    {visible.slice(0,limit).map((p,i)=>{
      const idx = p.rows.findIndex((row,j)=>questions[j].required && row.status===p.status)
      return <details className={s.profile} key={JSON.stringify([filter,i,p.name,p.answers])}>
        <summary>
          <b>{p.name}</b>
          <Status value={p.status}/>
          {weighted && <strong>{score(p)}</strong>}
          <ChevronDown size={16} aria-hidden="true"/>
          {p.status!=='pass' && idx>=0 && <small>{questions[idx].label} · {answerText(questions[idx],p.answers[p.rows[idx].id])}</small>}
        </summary>
        {p.rows.map((row,j)=>{
          const q = questions[j]
          return <div className={s.detail} key={row.id}>
            <b>{q.label}</b>
            <small>{q.required && '硬条件 · '}权重 {q.weight}</small>
            <Reason q={q} row={row} value={p.answers[q.id]}/>
          </div>
        })}
      </details>
    })}
    {visible.length>limit && <button type="button" className={s.load} onClick={()=>setLimit(n=>n+pageSize)}>再看 {Math.min(visible.length-limit,pageSize)} 份</button>}
  </div>
}

function readProfiles(template,text) {
  if (!text.trim()) return {}
  try {
    const records = JSON.parse(text.trim())
    const profiles = rankProfiles(template,records)
    const names = new Set(profiles.map(p=>p.name))
    if (names.size===records.length) return { profiles,records,names }
    // Assign suffixes in import order and keep the original JSON for export.
    const seen = new Set()
    const labeled = records.map(record=>{
      const name = record.name.trim()
      if (!seen.has(name)) {
        seen.add(name)
        return record
      }
      const label = uniqueName(name,names)
      names.add(label)
      return {...record,name:label}
    })
    return { profiles:rankProfiles(template,labeled),records,names }
  } catch (error) {
    return { error:error instanceof SyntaxError ? 'JSON 格式有误，请检查引号、逗号和方括号。' : error.message }
  }
}

function downloadProfiles(input) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([input],{type:'application/json'}))
  link.download = '筛选资料.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}

function FilterPanel({ template, current, batch }) {
  const demo = useMemo(()=>examples(template),[template])
  const demoProfiles = useMemo(()=>rankProfiles(template,demo),[template,demo])
  const {sample,setSample,input,replace,loading,setLoading,fileError,setFileError,generation} = batch
  const file = useRef(null)
  const profiles = sample ? demoProfiles : batch.profiles
  const error = !sample && batch.error
  async function readFile(event) {
    const selected = event.target.files?.[0]
    if (!selected) return
    event.target.value = ''
    setLoading(true)
    setFileError('')
    try {
      if (selected.size > 16*1024*1024) return setFileError('请选择不超过 16 MB 的 JSON 文件。')
      const text = await selected.text()
      if (!text.trim()) return setFileError('文件是空的。')
      const {error} = readProfiles(template,text)
      if (error) return setFileError('导入失败。'+error)
      replace(text,true)
    } catch {
      setFileError('无法读取这个文件。请重新选择，或直接粘贴内容。')
    } finally {
      setLoading(false)
    }
  }
  return <div className={s.layout}>
    <section className={s.editor}>
      <Intake current={current} filter/>
      <div className={s.sources} role="group" aria-label="资料来源">
        <button type="button" aria-pressed={sample} onClick={()=>setSample(true)}>示例资料</button>
        <button type="button" aria-pressed={!sample} onClick={()=>setSample(false)}>我的资料{current.count>0 && ' '+current.count}</button>
      </div>
      {sample ? <p>这三份虚构资料按当前模板生成，单独展示。</p> : <>
        <div className={s.line}>
          <input type="file" ref={file} accept=".json,application/json" onChange={readFile} hidden/>
          <button type="button" disabled={loading} onClick={()=>file.current.click()}>
            <FileUp size={16}/>{loading?'读取中…':input?'用文件替换':'导入 JSON'}
          </button>
          <button type="button" disabled={loading || !input} onClick={()=>replace('',true)}>清空列表</button>
        </div>
        <textarea aria-label="批量资料 JSON" placeholder="粘贴 JSON 数组，最多 1,000 份" value={input} spellCheck={false}
          autoComplete="off" disabled={loading} onChange={e=>replace(e.target.value)}/>
        {fileError && <p role="alert" className={s.error}>{fileError}</p>}
        {error && <p role="alert" className={s.error}>{error}</p>}
        <div className={s.line}>
          <p>只在本页处理，不自动上传。</p>
          <button type="button" disabled={loading || !current.count} onClick={()=>downloadProfiles(input)}><Download size={14}/>下载 JSON</button>
        </div>
      </>}
      <details className={s.more}>
        <summary>资料格式示例<ChevronDown size={15}/></summary>
        <p>每份资料填昵称和答案。答案用题目标识对应选项标识，准确值直接填数字。未答可以省略。</p>
        <pre>{JSON.stringify(demo.slice(0,2),null,2)}</pre>
        <details>
          <summary>题目和选项标识<ChevronDown size={15}/></summary>
          {template.questions.map(q=><div key={q.id} className={s.detail}>
            <b>{q.label} · <code>{q.id}</code></b>
            {q.options.map(option=><p key={option.id}>{option.label} · <code>{option.id}</code></p>)}
            {q.type==='numerical' && <p>可填数字{q.unit && '，单位为'+q.unit}</p>}
          </div>)}
        </details>
      </details>
    </section>
    {profiles ? <Profiles key={sample?'sample':generation} template={template} profiles={profiles}/> :
      <p className={s.empty}>{error?'修正资料后即可查看结果':'导入文件或粘贴资料后，即可查看结果'}</p>}
  </div>
}

export default function MatchPanel({ template:raw, mode, formats, format }) {
  const template = useMemo(()=>validateTemplate(raw),[raw])
  // Scoped to one open page. Never persist respondent data in storage or URLs.
  const previous = formats?.get(format)
  const [entries,setEntries] = useState(previous?.entries ?? {})
  const [name,setName] = useState(previous?.name ?? '')
  const [added,setAdded] = useState(previous?.added ?? false)
  const [sample,setSample] = useState(previous?.sample ?? true)
  const [input,setInput] = useState(previous?.input ?? '')
  useEffect(()=>{
    if (!formats) return
    formats.delete(format)
    if (!input && !name && !Object.keys(entries).length) return
    formats.set(format,{entries,name,added,sample,input})
    if (formats.size>3) formats.delete(formats.keys().next().value)
  },[formats,format,entries,name,added,sample,input])
  const [generation,setGeneration] = useState(0)
  const [fileError,setFileError] = useState('')
  const [loading,setLoading] = useState(false)
  const parsed = useMemo(()=>readProfiles(template,input),[template,input])
  const { records=[],names=new Set(),error } = parsed
  const count = records.length
  const answers = Object.fromEntries(Object.entries(entries).filter(([,item])=>item.value!=null)
    .map(([id,item])=>[id,item.value]))
  const answered = Object.keys(answers).length
  const invalidName = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(name)
  const invalid = invalidName || Object.values(entries).some(({text,value})=>text.trim()!=='' && value==null)
  const blocked = invalidName ? '请删除昵称中的控制字符。' : loading ? '正在读取文件…' : error ? '请先在筛选页修正我的资料。' :
    count>=1000 ? '已达到 1,000 份上限。' : ''
  const profile = {name:added ? name : uniqueName(name.trim() || '资料 '+(count+1),names),answers}
  function change(id,value,text='') {
    setEntries(prev=>({...prev,[id]:{value,text}}))
    setAdded(false)
  }
  function clear() {
    setEntries({})
    setName('')
    setAdded(false)
  }
  function replace(text,reset=false) {
    setInput(text)
    setAdded(false)
    setFileError('')
    if (reset) setGeneration(n=>n+1)
  }
  function append() {
    if (added || invalid || !answered || blocked) return
    // Append to the original input order, not the ranked presentation or sample list.
    replace(JSON.stringify([...records,profile],null,2),true)
    setSample(false)
    setName(profile.name)
    setAdded(true)
  }
  const current = {name,setName,entries,added,profile,answered,invalid,count,blocked,append,clear,change}
  const batch = {...parsed,sample,setSample,input,replace,loading,setLoading,fileError,setFileError,generation}
  return <div className={s.panel}>
    <div hidden={mode!=='answer'}><AnswerPanel template={template} current={current}/></div>
    <div hidden={mode!=='filter'}><FilterPanel template={template} current={current} batch={batch}/></div>
  </div>
}
