import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/router'
import Link from 'next/link'
import { ArrowRight, Check, ChevronRight, Clipboard, Code2, Download, FileUp, Library, ListFilter, PenLine, Play, Undo2 } from 'lucide-react'
import TemplateEditor from './TemplateEditor'
import MatchPanel from './MatchPanel'
import { validateTemplate } from './matching.mjs'
import { datingTemplate, friendshipTemplate, makeAgentPrompt } from './templates.mjs'
import { answerFormatKey, maxFileBytes, parseTemplateJSON, templateCode, templateFromCode, templatePath } from './templateFlow.mjs'
import s from './templates.module.css'

const tabs = [
  ['', '选模板', Library], ['edit','编辑',PenLine], ['json','AI 与 JSON',Code2],
  ['answer','试答',Play], ['filter','批量筛选',ListFilter]
]
const pretty = value => JSON.stringify(value,null,2)

function CoverArt({ weekend }) {
  const face = (x,y,color,tilt) => <g transform={'translate('+x+' '+y+') rotate('+tilt+')'}>
    <path d="M-25 21Q-36 37 -49 34M22 23Q29 38 40 33" fill="none"/>
    <path d="M-10 34v12h-8m28-12v12h8" fill="none"/>
    {weekend ? <rect x="-34" y="-31" width="68" height="65" rx="18" fill={color}/> :
      <circle r="35" fill={color}/>}
    <path d="M-10-5v6M10-5v6M-7 8q7 8 14 0" fill="none" strokeWidth="3.6"/>
  </g>
  return <svg className={s.art} viewBox="0 0 260 138" fill="none" stroke="currentColor" strokeWidth="2.4"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <ellipse cx="129" cy="120" rx="86" ry="6" fill="#161a2414" stroke="none"/>
    {face(81,72,weekend?'#93dfb7':'#ffda48',-9)}
    {face(176,72,weekend?'#ffda48':'#91a3ff',9)}
    {weekend ? <g transform="translate(129 28) rotate(-26)">
      <path d="M-7 8l-7-23 9 3 5-5 6 5 9-3L7 8z" fill="white"/>
      <path d="M-5-11l3 18m8-17L2 7"/>
      <path d="M-8 7H8q0 14-8 14T-8 7Z" fill="#ff836e"/>
    </g> : <path d="M129 44C122 37 104 27 109 16Q116 3 129 17Q142 3 149 16C154 27 136 37 129 44Z" fill="#ff8672"/>}
    <path d="M44 30l-7-9m1 18-12-2m190-8 7-10m-2 19 12-3"/>
  </svg>
}

function Gallery({ current, loadFile }) {
  const choices = [[datingTemplate,'身高、体重、学历、家庭净资产、年收入'],[friendshipTemplate,'周末活动、方便的时段、活动时长']]
  return <>
    <div className={s.top}>
      <h1>从一份模板开始</h1>
      <div className={s.tools}>
        <Link href="/templates/json"><Code2 size={17}/>用 AI 改题</Link>
        <button onClick={loadFile}><FileUp size={17}/>导入模板</button>
      </div>
    </div>
    <div className={s.cards}>
      {choices.map(([template,caption],i)=><article key={template.title}>
        <CoverArt weekend={i===1}/>
        <div className={s.cardCopy}>
          <small>{template.questions.length} 道题</small>
          <h2>{template.title}</h2>
          <p>{caption}</p>
          <div className={s.tools}>
            <Link className={s.start} href={templatePath('edit',templateCode(template))}>编辑模板 <ArrowRight size={17}/></Link>
            <Link href={templatePath('answer',templateCode(template))}>试答</Link>
            <Link href={templatePath('filter',templateCode(template))}>批量筛选</Link>
          </div>
        </div>
      </article>)}
    </div>
    {current && <Link className={s.resume} href={templatePath('edit',current.code)}>继续编辑「{current.template.title}」<ChevronRight size={17}/></Link>}
    <details className={s.note}>
      <summary>怎么做一份自己的问卷？</summary>
      <p>选一个例子，改掉题目和条件。也可以复制「AI 与 JSON」里的提示词，请你常用的 AI 按要求出题，再把它给的 JSON 粘回来。</p>
      <p>点「分享」就能复制试答链接。对方能看到题目和筛选条件。答案和批量资料只在本机处理，如需收集，请对方自行复制资料给你。</p>
    </details>
  </>
}

function download(template) {
  const blob = new Blob([pretty(template)],{type:'application/json'})
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'questionnaire.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1500)
}

export default function Templates({ tab, shareAction, copy, workspace }) {
  const router = useRouter()
  const file = useRef(null)
  const large = workspace.current.large
  // A URL fragment is only visible in the browser. Do not hydrate a public
  // example as a different custom form on the first client render.
  const [mounted,setMounted] = useState(false)
  useEffect(()=>setMounted(true),[])
  const fragment = mounted && router.isReady ? router.asPath.split('#').slice(1).join('#') : ''
  const snapshot = useMemo(()=>{
    try {
      const template = fragment.startsWith('local-') ? large.get(fragment) : templateFromCode(fragment)
      if (!template) throw new Error('这份模板只在原来的页面里，请重新导入 JSON 文件。')
      return {template,code:fragment}
    } catch (error) { return {error:error.message} }
  },[fragment,large])
  const [draft,setDraft] = useState(null)
  const [raw,setRaw] = useState(null)
  const [issue,setIssue] = useState('')
  const [busy,setBusy] = useState(false)
  const [recent,setRecent] = useState(workspace.current.recent)
  const editing = tab==='edit' || tab==='json'
  const template = snapshot.template
  const current = draft || template
  const errorRef = useRef(null)

  useEffect(()=>{
    setDraft(null)
    setRaw(null)
    setIssue('')
    if (template && fragment && fragment!=='weekend') {
      workspace.current.recent = snapshot
      setRecent(snapshot)
    }
  },[snapshot])
  useEffect(()=>{
    if (issue) errorRef.current?.focus()
  },[issue])

  function value() {
    if (tab==='json' && raw!==null) return parseTemplateJSON(raw)
    return validateTemplate(current)
  }
  function attempt(fn) {
    setIssue('')
    try { fn() } catch (error) { setIssue(error.message) }
  }
  function reset() { setDraft(null); setRaw(null); setIssue('') }
  function navigate(target,next) {
    let code
    try { code = templateCode(next) }
    catch (error) {
      if (!error.message.includes('12 KiB')) throw error
      if (fragment.startsWith('local-') && pretty(template)===pretty(next)) code = fragment
      else {
        code = 'local-'+crypto.randomUUID()
        large.set(code,next)
      }
    }
    router.push(templatePath(target,code)).then(changed=>{ if (changed) reset() })
  }
  function follow(e,target) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button!==0) return
    e.preventDefault()
    attempt(()=>navigate(target,value()))
  }
  async function readFile(event) {
    const selected = event.target.files?.[0]
    if (!selected) return
    event.target.value = ''
    setBusy(true)
    try {
      if (selected.size>maxFileBytes) throw new Error('请选择 4 MiB 以内的 JSON 文件。')
      navigate('edit',parseTemplateJSON(await selected.text()))
    } catch (error) { setIssue(error.message) }
    finally { setBusy(false) }
  }
  useEffect(()=>{
    shareAction.current = ()=>attempt(()=>{
      if (snapshot.error) throw new Error(snapshot.error)
      const path = tab ? templatePath(tab==='filter'?'filter':'answer',templateCode(value())) : '/templates'
      copy(window.location.origin+path,tab?'模板链接已复制，含筛选条件，不含回答':'链接已复制')
    })
    return ()=>{ shareAction.current = null }
  })
  const upload = ()=>file.current?.click()
  if (tab && !mounted) return <section className={s.studio} aria-label="加载模板" aria-busy="true"/>
  const format = template ? answerFormatKey(template) : ''
  return <section className={s.studio}>
    <input type="file" accept=".json,application/json" hidden disabled={busy} onChange={readFile} ref={file}/>
    {(snapshot.error || issue) && <div className={s.warning} ref={errorRef} tabIndex={-1} role="alert">
      <span>{issue || snapshot.error}</span>
      {snapshot.error ? <Link href="/templates">重新选模板</Link> : <button onClick={reset}><Undo2 size={15}/>撤销本次修改</button>}
    </div>}
    {template && (!tab ? <Gallery current={recent} loadFile={upload}/> : <>
      <nav className={s.nav} aria-label="模板工具">
        {tabs.map(([id,label,Icon])=><Link key={id} aria-current={tab===id?'page':undefined}
          href={templatePath(id,fragment)} onClick={e=>follow(e,id)}><Icon size={16}/>{label}</Link>)}
      </nav>
      {fragment.startsWith('local-') && <p className={s.warning}>模板较大，请导出文件保存或分享。这个地址只能在当前页面使用。</p>}
      <div className={s.top}>
        <div>
          <h1>{editing ? (tab==='edit'?'编辑模板':'用 AI 改题') : template.title}</h1>
          {!editing && template.description && <p>{template.description}</p>}
        </div>
        <div className={s.tools}>
          {editing && <button onClick={upload}><FileUp size={16}/>导入模板</button>}
          <button onClick={()=>attempt(()=>download(value()))}><Download size={16}/>导出模板</button>
          {editing && <button className={s.start} onClick={()=>attempt(()=>navigate(tab==='edit'?'answer':'edit',value()))}>
            {tab==='edit'?<>去试答<ArrowRight size={17}/></>:<><Check size={17}/>应用模板</>}
          </button>}
        </div>
      </div>
      {tab==='edit' && <div className={s.work}>
        <TemplateEditor key={fragment} value={current} onChange={t=>{setDraft(t);setIssue('')}}/>
        <div className={s.tools}>
          <button onClick={()=>attempt(()=>navigate('filter',value()))}>批量筛选<ChevronRight size={16}/></button>
          <button className={s.start} onClick={()=>attempt(()=>navigate('answer',value()))}>去试答<ArrowRight size={16}/></button>
        </div>
      </div>}
      {tab==='json' && <div className={s.inputArea}>
        <div>
          <h2>1　把提示词发给 AI</h2>
          <p>复制当前模板和格式要求，再告诉它你想问什么。</p>
          <blockquote>例如，帮我找个周末跑步的搭子。周六上午得有空，距离最好在 5 到 8 公里之间。</blockquote>
          <div className={s.tools}>
            <button onClick={()=>attempt(()=>copy(makeAgentPrompt(value()),'提示词已复制'))}><Clipboard size={16}/>复制提示词</button>
            <a href="/template.schema.json" target="_blank" rel="noopener noreferrer">JSON Schema</a>
          </div>
        </div>
        <div>
          <h2>2　粘贴生成的模板</h2>
          <textarea aria-label="模板 JSON" value={raw??pretty(template)} onFocus={e=>{if(raw===null)e.target.select()}}
            onChange={e=>{setRaw(e.target.value);setIssue('')}} spellCheck={false} autoComplete="off"/>
          <div className={s.tools}>
            <button onClick={reset} disabled={raw===null}>还原</button>
            <button className={s.start} onClick={()=>attempt(()=>navigate('edit',value()))}><Check size={16}/>应用模板</button>
          </div>
        </div>
      </div>}
      <div hidden={editing}>
        <MatchPanel key={format} mode={tab} template={template} formats={workspace.current.formats} format={format}/>
      </div>
      <p className={s.foot}>回答和批量资料只在本机处理。<Link href="/agreement">了解详情</Link></p>
    </>)}
  </section>
}
