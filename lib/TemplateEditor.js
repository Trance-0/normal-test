import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, ListChecks, Plus, Ruler, Trash2, X } from 'lucide-react'
import { formatRange, validateTemplate } from './matching.mjs'
import s from './templateEditor.module.css'

const types = { categorical:'分类题', numerical:'数值题' }
const emptyRange = () => ({min:null,max:null})
const replace = (items,i,value) => items.map((item,j)=>i===j ? value : item)
const remove = (items,i) => items.filter((_,j)=>i!==j)
const blankOptions = () => [{id:'o1',label:''},{id:'o2',label:''}]

function freshId(used, prefix) {
  let i=1
  while (used.has(prefix+i)) i++
  const id = prefix+i
  used.add(id)
  return id
}

function newQuestion(id,type) {
  return {
    id,type,label:'',required:false,weight:1,
    ...(type==='categorical' ? {target:[],options:blankOptions()} : {target:emptyRange(),options:[]})
  }
}

function summary(q) {
  if (q.type==='categorical') {
    const accepted = Array.isArray(q.target) ? q.target : []
    const options = (q.options ?? []).filter(o=>accepted.includes(o.id))
    return options.map(o=>o.label?.trim()).filter(Boolean).join(' 或 ') || '请选择接受的选项'
  }
  if (q.target?.min==null && q.target?.max==null) return '请设置目标范围'
  try { return formatRange(q.target)+(q.unit?' '+q.unit:'') }
  catch { return '请检查目标范围' }
}

function issue(q,index) {
  if (!q.label?.trim()) return '请填写题目。'
  if (q.type==='categorical' && !q.options?.length) return '请至少添加一个选项。'
  if (q.options?.some(o=>!o.label?.trim())) return '请补全选项名称。'
  if (q.type==='categorical' && !q.target?.length) return '请至少勾选一个可以接受的选项。'
  try {
    validateTemplate({version:1,title:'草稿',questions:[q]})
    return ''
  } catch (error) {
    return error.message.replaceAll('第 1 题','第 '+(index+1)+' 题')
  }
}

function NumberInput({ value, onChange, optional, ...attrs }) {
  return <input type="number" inputMode="decimal" step="any" value={value ?? ''} {...attrs}
    onChange={e=>{
      const {valueAsNumber,validity} = e.target
      onChange(Number.isFinite(valueAsNumber) ? valueAsNumber : optional && !validity.badInput ? null : '')
    }}/>
}

function RangeFields({ label, range, onChange }) {
  const current = range ?? emptyRange()
  return <div className={s.range}>
    {['min','max'].map(key=>{
      const title = key==='min'?'下限':'上限'
      const flag = key+'Inclusive'
      const bound = current[key]!=null && current[key]!==''
      return <div key={key} className={s.edge}>
        <label>{title}
          <NumberInput optional aria-label={label+'的'+title} value={current[key]} placeholder="不限"
            onChange={value=>onChange({...current,[key]:value,
              [flag]:value!=null && (!bound || current[flag]!==false)})}/>
        </label>
        <label className={s.check}>
          <input type="checkbox" checked={bound && current[flag]!==false} disabled={!bound}
            aria-label={label+'包含'+title} onChange={e=>onChange({...current,[flag]:e.target.checked})}/>
          含{title}
        </label>
      </div>
    })}
  </div>
}

function OptionsEditor({ q, update, allocated }) {
  const numerical = q.type==='numerical'
  const options = q.options ?? []
  const target = Array.isArray(q.target) ? q.target : []
  function add() {
    const option = {id:freshId(allocated(),'o'),label:''}
    if (numerical) {
      const prev = options.at(-1)?.range
      option.range = Number.isFinite(prev?.max)
        ? {min:prev.max,minInclusive:prev.maxInclusive===false,max:null} : emptyRange()
    }
    update({options:[...options,option]})
  }
  return <div className={s.options}>
    <div className={s.line}>
      <b>{numerical?'区间选项（可选）':'选项'}</b>
      <span>{numerical?'也可以直接填准确值':'勾选接受的答案，可多选'}</span>
    </div>
    {options.map((o,i)=>{
      const name = '选项 '+(i+1)
      const checked = target.includes(o.id)
      const patch = change=>update({options:replace(options,i,{...o,...change})})
      return <div key={o.id} className={s.option} data-selected={checked}>
        <div className={s.optionHead}>
          {!numerical && <label className={s.check}>
            <input type="checkbox" aria-label={'接受'+name} checked={checked}
              onChange={e=>update({target:e.target.checked ? [...target,o.id] : target.filter(id=>id!==o.id)})}/>
            接受
          </label>}
          <input type="text" aria-label={name+'的名称'} maxLength={300} placeholder={name} value={o.label ?? ''}
            onChange={e=>patch({label:e.target.value})}/>
          <button type="button" aria-label={'移除'+name} title="移除选项" onClick={()=>update({
            options:remove(options,i),...(!numerical && {target:target.filter(id=>id!==o.id)})
          })}><X size={16}/></button>
        </div>
        {numerical && <RangeFields label={name} range={o.range} onChange={range=>patch({range})}/>}
      </div>
    })}
    <button type="button" className={s.add} disabled={options.length>=30} onClick={add}>
      <Plus size={15}/>{options.length>=30?'已满 30 项':numerical?'添加区间':'添加选项'}
    </button>
  </div>
}

function QuestionEditor({ q, update, move, first, last, discard, allocated, focus }) {
  const [confirm,setConfirm] = useState('')
  const numerical = q.type==='numerical'
  function switchType(type) {
    const options = (q.options ?? []).map(({id,label})=>({id,label}))
    if (type==='numerical') {
      update({type,target:emptyRange(),options:options.map(o=>({...o,range:emptyRange()}))})
    } else {
      update({type,target:[],options:options.length ? options : blankOptions()})
    }
    setConfirm('')
  }
  return <div className={s.form}>
    <label className={s.field}>题目
      <input type="text" value={q.label ?? ''} maxLength={300} autoFocus={focus} placeholder="例如，每周能投入多少时间？"
        onChange={e=>update({label:e.target.value})}/>
    </label>
    <div className={s.settings}>
      <label>题型
        <select value={q.type} onChange={e=>setConfirm(e.target.value)}>
          {Object.entries(types).map(([value,name])=><option key={value} value={value}>{name}</option>)}
        </select>
      </label>
      <label>权重
        <NumberInput value={q.weight} min={0} max={100} placeholder="0–100" onChange={weight=>update({weight})}/>
      </label>
      <label className={s.check}>
        <input type="checkbox" checked={!!q.required} onChange={e=>update({required:e.target.checked})}/>
        硬条件
      </label>
      {numerical && <label>单位
        <input type="text" value={q.unit ?? ''} maxLength={32} placeholder="如 小时" onChange={e=>update({unit:e.target.value})}/>
      </label>}
    </div>
    {types[confirm] && <div className={s.confirm}>
      <span>改成{types[confirm]}后，需重新设置目标{numerical?'，原区间将清除':'和区间'}。</span>
      <button type="button" onClick={()=>setConfirm('')}>取消</button>
      <button type="button" onClick={()=>switchType(confirm)}>确认更改</button>
    </div>}
    {numerical && <div>
      <div className={s.line}><b>目标范围</b><span>至少填一端</span></div>
      <RangeFields label="目标范围" range={q.target} onChange={target=>update({target})}/>
    </div>}
    <OptionsEditor q={q} update={update} allocated={allocated}/>
    <div className={s.bottom}>
      <code title="题目标识">{q.id}</code>
      <button type="button" disabled={first} aria-label="上移题目" title="上移题目" onClick={()=>move(-1)}><ChevronUp size={16}/></button>
      <button type="button" disabled={last} aria-label="下移题目" title="下移题目" onClick={()=>move(1)}><ChevronDown size={16}/></button>
      {confirm==='delete' ? <>
        <button type="button" onClick={()=>setConfirm('')}>取消</button>
        <button type="button" className={s.danger} onClick={discard}>确认删除</button>
      </> : <button type="button" className={s.danger} onClick={()=>setConfirm('delete')}><Trash2 size={14}/>删除题目</button>}
    </div>
  </div>
}

export default function TemplateEditor({ value, onChange }) {
  const questions = value.questions ?? []
  const [active,setActive] = useState(questions[0]?.id ?? null)
  const [focus,setFocus] = useState(null)
  const allocated = useRef(new Map())
  const id = useId()
  // Avoid reusing a removed identifier for a different question or answer.
  useEffect(()=>{
    const map = allocated.current
    for (const q of questions) {
      if (!map.has(q.id)) map.set(q.id,new Set())
      const ids = map.get(q.id)
      for (const option of q.options ?? []) ids.add(option.id)
    }
  },[questions])
  const update = patch=>onChange({...value,...patch})
  function add(type) {
    const used = new Set([...allocated.current.keys(),...questions.map(q=>q.id)])
    const q = newQuestion(freshId(used,'q'),type)
    update({questions:[...questions,q]})
    setActive(q.id)
    setFocus(q.id)
  }
  function move(i,delta) {
    const next = questions.slice()
    const [q] = next.splice(i,1)
    next.splice(i+delta,0,q)
    update({questions:next})
  }
  return <div className={s.editor}>
    <div className={s.intro}>
      <label className={s.field}>模板标题
        <input type="text" value={value.title ?? ''} maxLength={100} placeholder="例如，周末活动搭子" onChange={e=>update({title:e.target.value})}/>
      </label>
      <label className={s.field}>简介（选填）
        <textarea rows={2} maxLength={1000} value={value.description ?? ''} placeholder="这份模板适合谁？"
          onChange={e=>update({description:e.target.value})}/>
      </label>
    </div>
    <div className={s.overview}>
      <b>{questions.length} 道题 · {questions.filter(q=>q.required).length} 个硬条件</b>
      <details>
        <summary>硬条件和权重怎么算？</summary>
        <p>硬条件要全部满足才能通过。权重决定每道题占总分的比例，填 0 到 100。填 0 的题不计分，仍可作为硬条件。</p>
      </details>
    </div>
    {questions.map((q,i)=>{
      const open = q.id===active
      const error = issue(q,i)
      return <section key={q.id} className={s.card} data-open={open}>
        <button type="button" className={s.heading} aria-expanded={open} aria-controls={id+i}
          onClick={()=>{setActive(open?null:q.id);setFocus(null)}}>
          <b>{String(i+1).padStart(2,'0')}</b>
          <span>
            <strong>{q.label?.trim() || '未命名题目'}</strong>
            <small>{types[q.type]}{q.required?' · 硬条件':''} · 权重 {q.weight===''?'—':q.weight} · {summary(q)}</small>
          </span>
          <ChevronDown size={17}/>
        </button>
        <div id={id+i} hidden={!open}>
          {open && <QuestionEditor q={q} allocated={()=>allocated.current.get(q.id) ?? new Set(q.options?.map(o=>o.id))}
            first={i===0} last={i===questions.length-1} focus={q.id===focus}
            update={patch=>update({questions:replace(questions,i,{...q,...patch})})}
            move={delta=>move(i,delta)}
            discard={()=>{update({questions:remove(questions,i)});setActive(null)}}/>}
        </div>
        {error && <p className={s.error}>{error}</p>}
      </section>
    })}
    <div className={s.new}>
      <button type="button" disabled={questions.length>=30} onClick={()=>add('categorical')}><ListChecks size={17}/>添加分类题</button>
      <button type="button" disabled={questions.length>=30} onClick={()=>add('numerical')}><Ruler size={17}/>添加数值题</button>
      {questions.length>=30 && <span>已满 30 题</span>}
    </div>
  </div>
}
