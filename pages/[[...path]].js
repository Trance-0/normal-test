import Head from 'next/head'
import dynamic from 'next/dynamic'
import { LayoutTemplate } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { publicPath, routes } from '../lib/routes.mjs'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronRight, ChartNoAxesColumn, Code2, Copy, Eye, FileText, HelpCircle, History as HistoryIcon, Menu, RotateCcw, Share2, Shuffle, Star, X } from 'lucide-react'
import { repository } from '../lib/repository.mjs'
import { activeQuestions, report, reportQuestions, shareSummary } from '../lib/model.mjs'
import { drawStudies } from '../lib/papers.mjs'
import { drawDemo } from '../lib/demo.mjs'
import { changeAnswer, choiceOf, rateLabel } from '../lib/answers.mjs'
import { settingsAfterEdit } from '../lib/report.mjs'
import useStatistics from '../lib/useStatistics'
import ChoiceFeedback, { distributionFor } from '../lib/ChoiceFeedback'
import { Agreement, History, SavePanel } from '../lib/Records'
import Footnote from '../lib/Footnote'
import Experiment from '../lib/Experiment'
import s from '../lib/normal.module.css'

const title = '「正常人」测试'
const Templates = dynamic(() => import('../lib/Templates.js'))
const digits = n => String(n).padStart(2, '0')

function Cover({ resume }) {
  return <>
    <div className={s.hero}>
      <div className={s.intro}>
        <div className={s.kicker}><span/> 一场关于「平常」的实验</div>
        <h1>你是个<br/><em>「正常人」</em>吗<span>？</span></h1>
        <p>每一条看起来都很平常。放在一起呢？</p>

        <div className={s.actions}>
          <Link className={s.primary} href="/test">{resume ? '继续答题' : '开始测试'} <ArrowRight/></Link>
          <Link className={s.link} href="/demo">示例报告 <ArrowUpRight size={18}/></Link>
        </div>
      </div>
      <img className={s.art} src="/normal-friends.svg" alt="举着放大镜观察伙伴的黄色小花，身旁是蓝色和橘色的小伙伴" width="560" height="470"/>
    </div>
    <Link className={s.lab} href="/lab">
      <span className={s.labIcon}><ChartNoAxesColumn/></span>
      <span>概率实验</span>
      <strong>一万人里，有几个「正常人」？</strong>
      <span className={s.labDots} aria-hidden="true">{Array.from({ length: 36 }, (_, i) => <i key={i}/>)}</span>
      <ArrowUpRight size={24}/>
    </Link>
  </>
}

function Question({ q, index, total, answer, update, back, next, stats, refresh, article, editing, followUp }) {
  const [lesson, setLesson] = useState(false)
  const ready = choiceOf(q,answer) !== null
  const data = ready ? distributionFor(q,stats) : null
  const skip = () => next(true)
  return <section className={s.quiz}>
    <div className={s.progressHeader}>
      <button onClick={back}><ArrowLeft size={17}/>{editing ? '取消修改' : index ? '上一题' : '返回首页'}</button>
      <b>{digits(index + 1)} <span>/ {digits(total)}</span></b>
    </div>
    <div className={s.progress}><div style={{ width: (index + 1) / total * 100 + '%' }}/></div>
    <div className={s.sheet}>
      {q.type === 'math' && <div className={s.kicker+' '+s.questionIndex}><span/>动手算一算</div>}
      <h1>{q.title}</h1>
      <p className={s.hint}>{q.hint}</p>
      {q.lesson && <>
        <button className={s.book} aria-expanded={lesson} onClick={() => setLesson(!lesson)}><BookOpen size={18}/>{lesson ? '收起例子' : '先看一个例子'}</button>
        {lesson && <p className={s.tip}>{q.lesson}</p>}
      </>}
      {q.options && <div className={s.options} role="group" aria-label="选择一个最符合的选项">
        {q.options.map(({ label }, i) => <button key={label} aria-pressed={answer.choice === i}
          onClick={() => update(i)}><b>{'ABCDEFGH'[i]}</b><span>{label}</span>
          {data && <span className={s.rate}>{rateLabel(data.counts[i]/data.n)}</span>}
          {answer.choice === i && <Check size={19}/>}</button>)}
      </div>}
      {ready && <ChoiceFeedback q={q} answer={answer} stats={stats} refresh={refresh}/>}
      <div className={s.nav}>
        <button className={s.link} onClick={skip}>{editing || index === total - 1 ? '跳过，查看报告' : '跳过'}</button>
        <button className={s.primary} disabled={!ready} onClick={() => next(false)}>{editing && !followUp || index + 1 === total ? '查看报告' : '下一题'}<ArrowRight size={20}/></button>
      </div>
    </div>
    <Footnote id={q.id} start={article} reveal={ready}/>
  </section>
}

function Results({ route, shuffle, answers, version, mode, demo, saved, close, start, reset, edit, copy, openAgreement, stats, refresh, articles, session, settings, onHistory }) {
  const [showCopy, setShowCopy] = useState(false)
  const lines = shareSummary(report(answers, reportQuestions(answers,version)))
  const excerpt = [title + ' · 我的观察摘要', ...lines, '只代表本次答题，欢迎交流自己的故事。'].join('\n')
  return <section className={s.quiz+' '+s.labPage}>
    <div className={s.progressHeader}>
      <button className={s.link} onClick={close}><ArrowLeft size={17}/>{saved ? '我的记录' : demo ? '返回首页' : '回看答题'}</button>
      {demo && <button className={s.link} onClick={shuffle}><Shuffle size={16}/>换一份</button>}
    </div>
    <Experiment tab={route.tab} basePath={route.basePath} answers={answers} stats={stats} refresh={refresh} articles={articles} version={version} settings={settings}
      edit={!demo && !saved ? edit : null} heading={demo ? '示例报告 · 随机作答' : saved ? '历史答卷' : '你的观察报告'}>
      {!demo && !saved && <SavePanel answers={answers} mode={mode} session={session} openAgreement={openAgreement} onHistory={onHistory}/>}
      <div className={s.reportActions}>
        {demo ? <button className={s.primary} onClick={start}>自己试一试 <ArrowRight size={18}/></button> :
          <>
            {lines.length>0 && <button className={s.link} onClick={()=>setShowCopy(v=>!v)} aria-expanded={showCopy}>
              <Eye size={17}/> {showCopy ? '收起摘要' : '预览分享摘要'}</button>}
            {!saved && <button className={s.link} onClick={reset}><RotateCcw size={15}/>重新测试</button>}
          </>}
      </div>
      {showCopy && <div className={s.tip}>{excerpt}<button className={s.book} onClick={() => copy(excerpt)}><Copy size={16}/> 复制摘要</button></div>}
    </Experiment>
  </section>
}

export function getStaticPaths() {
  return { paths:routes.map(r => r.path), fallback:false }
}

export function getStaticProps({ params }) {
  const path = '/' + (params.path || []).join('/')
  const route = routes.find(r=>r.path===path)
  return route ? { props:{ route } } : { notFound:true }
}

export default function NormalTest({ route }) {
  const router = useRouter()
  const screen = route.screen
  const [finished, setFinished] = useState(false)
  const [articles, draw] = useState({})
  const [stats,refresh] = useStatistics(['test','lab','demo','result','saved'].includes(screen))
  const templateShare = useRef(null)
  const templates = useRef(null)
  if (!templates.current) templates.current = {large:new Map(),formats:new Map(),recent:null}
  const prior = useRef('/')
  const priorMain = useRef('/')
  const [saved, setSaved] = useState(null)
  const [menu, setMenu] = useState(false)
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState({})
  const [session, setSession] = useState({})
  const [editing, setEditing] = useState(null)
  const reportSettings = useState({})
  const [lastReport, setLastReport] = useState(answers)
  // Compare only on return to the report, including browser navigation.
  // Intermediate choices and cancelled edits keep the original assumptions.
  if (screen === 'result' && finished && lastReport !== answers) {
    setLastReport(answers)
    reportSettings[1](changes=>settingsAfterEdit(changes,lastReport,answers))
  }
  const demoSettings = useState({})
  const [sample, setSample] = useState(null)
  function shuffle() {
    setSample(drawDemo())
    demoSettings[1]({})
  }
  useEffect(() => {
    if (screen === 'demo') shuffle()
  }, [screen])
  const labSettings = useState({})
  const [modal, setModal] = useState('')
  const [toast, setToast] = useState('')
  const dialog = useRef(null)
  const timer = useRef()
  const list = activeQuestions(answers)
  const q = list[index]
  const followUp = editing && list[index+1] && !activeQuestions(editing.answers).includes(list[index+1])
  const resume = index > 0 || Object.keys(answers).length > 0
  const go = path => router.push(path)
  const start = () => go('/test')
  const home = () => go('/')
  useEffect(() => {
    setMenu(false)
    if (screen === 'saved' && !saved) { router.replace('/records'); return }
    if (screen === 'result' && !finished) { router.replace('/test'); return }
    if (screen === 'home' && ['#lab','#demo'].includes(window.location.hash)) {
      router.replace('/'+window.location.hash.slice(1))
      return
    }
    if (!['info','agreement'].includes(screen)) prior.current = screen === 'templates' ? router.asPath : route.path
    if (['test','demo','home','result'].includes(screen)) priorMain.current = route.path
    if (['test','demo','lab','saved','result'].includes(screen) && !Object.keys(articles).length)
      draw(drawStudies())
  }, [route.path, screen, finished, saved, router, articles])
  function openModal(name) {
    setMenu(false)
    setModal(name)
  }
  function revisit(position, edit = false) {
    const target = list[position]
    if (!target) return
    if (edit) setEditing({answers, index, path:route.path})
    setIndex(position)
    start()
  }
  useEffect(() => {
    window.scrollTo(0, 0)
    document.getElementById('normal-content')?.focus({ preventScroll: true })
  }, [index, screen])
  useEffect(() => {
    if (modal && dialog.current) {
      dialog.current.showModal()
      dialog.current.scrollTop = 0
    }
  }, [modal])
  useEffect(() => () => clearTimeout(timer.current), [])
  function next(skip) {
    const nextAnswers = skip ? changeAnswer(answers,q.id,null,editing?.answers) : answers
    setAnswers(nextAnswers)
    if (editing && !(followUp && !skip) || index + 1 >= activeQuestions(nextAnswers).length) {
      setEditing(null)
      setFinished(true)
      go(editing?.path || '/report')
    } else setIndex(index+1)
  }
  function back() {
    if (!editing) return index ? revisit(index-1) : home()
    setAnswers(editing.answers)
    setIndex(editing.index)
    setEditing(null)
    go(editing.path)
  }
  function restart() {
    setFinished(false)
    setSession({})
    reportSettings[1]({})
    setLastReport({})
    setEditing(null)
    setAnswers({})
    draw({})
    setIndex(0)
    home()
    dialog.current.close()
  }
  async function copy(text, message = '摘要已复制') {
    try {
      await navigator.clipboard.writeText(text)
      setToast(message)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setToast(''), 3200)
    } catch { window.prompt('请手动复制', text) }
  }
  function share() {
    if (screen === 'templates' && templateShare.current) return templateShare.current()
    const path = publicPath(route)
    copy(window.location.origin + path, path === route.path ? '链接已复制' : '已复制概率实验链接，不含个人回答')
  }
  return <div className={s.page} lang="zh-CN">
    <Head><title>{route.label + ' · ' + title}</title>{['saved','history','result'].includes(screen) && <meta name="robots" content="noindex"/>}<meta name="description" content="和朋友一起，从真实经历和动手小题里看看彼此如何思考和相处。"/></Head>
    <div className={s.wrap}>
      <header className={s.header} onKeyDown={e => { if (e.key === 'Escape') setMenu(false) }}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false) }}>
        <Link className={s.brand} href="/">
          <svg width="37" height="37" viewBox="-24 -24 48 48" aria-hidden="true">
            {Array.from({ length: 8 }, (_, i) => <ellipse key={i} fill="currentColor" ry="13" rx="7.4" cy="-10" transform={`rotate(${i * 45})`}/>)}
            <path stroke="white" strokeWidth="3.2" strokeLinecap="round" fill="none" d="M-5-6v4M5-6v4M-7 4q7 9 14 0"/>
          </svg>人类观察室
        </Link>
        <button className={s.menu} aria-expanded={menu} aria-controls="nav" aria-label="菜单" onClick={() => setMenu(!menu)}>
          {menu ? <X/> : <Menu/>}
        </button>
        <nav onClick={()=>setMenu(false)} id="nav" aria-label="主导航" className={s.links} data-open={menu}>
          <Link href="/lab" aria-current={screen==='lab'?'page':undefined}><ChartNoAxesColumn size={17}/>概率实验</Link>
          <Link href="/templates" aria-current={screen==='templates'?'page':undefined}><LayoutTemplate size={17}/>问卷模板</Link>
          <Link href="/records" aria-current={screen==='history'?'page':undefined}><HistoryIcon size={17}/>我的记录</Link>
          <Link href="/info" aria-current={screen==='info'?'page':undefined}><HelpCircle size={17}/>测试说明</Link>
          <Link href="/agreement" aria-current={screen==='agreement'?'page':undefined}><FileText size={17}/>用户协议</Link>
          <a className={s.source} href={repository} target="_blank" rel="noopener noreferrer" aria-label="源码（在新标签页打开 GitHub）">
            <span aria-hidden="true"><Code2 size={18}/>源码</span>
            <span aria-hidden="true"><Star size={17}/>喜欢请 Star</span>
          </a>
        </nav>
        <button className={s.share} onClick={share}><Share2 size={16}/>分享</button>
      </header>
      <main id="normal-content" className={s.main} tabIndex={-1}>
        {screen === 'home' && <Cover resume={resume}/>}
        {screen === 'templates' && <Templates tab={route.tab} shareAction={templateShare} copy={copy} workspace={templates}/>}
        {screen === 'test' && <Question key={q.id} q={q} stats={stats} refresh={refresh} article={articles[q.id]} index={index} total={list.length} answer={answers[q.id] || {}}
          update={choice => setAnswers(current => changeAnswer(current,q.id,choice,editing?.answers))}
          editing={editing} followUp={followUp} back={back} next={next}/>}
        {['history', 'lab'].includes(screen) && <section className={screen === 'lab' ? s.quiz + ' ' + s.labPage : s.quiz}>
          <button className={s.link} onClick={() => go(priorMain.current)}><ArrowLeft size={17}/>返回</button>
          {screen === 'lab' ? <Experiment tab={route.tab} basePath={route.basePath} stats={stats} refresh={refresh} articles={articles} settings={labSettings}/> :
            <><h1>我的记录</h1><History onOpen={data => { setSaved(data); go('/records/report') }}/></>}
        </section>}
        {(screen==='result' && finished || screen==='demo' && sample || screen==='saved' && !!saved) && <Results route={route} shuffle={shuffle} key={screen} demo={screen === 'demo'} saved={screen === 'saved'}
          answers={screen === 'demo' ? sample : screen==='saved' ? saved.answers : answers} version={screen==='saved' ? saved.version : undefined} mode={screen==='saved' ? saved.mode : 'choice'} stats={stats} refresh={refresh} articles={articles}
          close={screen === 'demo' ? home : screen==='saved' ? () => go('/records') : start} start={start} copy={copy} reset={() => openModal('reset')}
          openAgreement={() => go('/agreement')} session={session} onHistory={() => go('/records')}
          settings={screen === 'demo' ? demoSettings : screen === 'result' ? reportSettings : undefined}
          edit={id => revisit(list.findIndex(item => item.id === id), true)}/>}
        {['info','agreement'].includes(screen) && <section className={s.quiz}>
          <button className={s.link} onClick={()=>go(prior.current)}><ArrowLeft size={17}/>返回</button>
          <article className={s.sheet+' '+s.reading}>{screen==='agreement' ? <Agreement/> : <>
            <h1>什么叫「正常」？</h1>
            <p>我们常说，想认识几个正常人。可真要说清楚，什么样的人算正常？</p>
            <p>把那些看似平常的要求一条条列出来，我才发现，能同时做到这些，已经很了不起了。</p>
            <p>选最接近你真实经历的一项。想不起来、不方便说，可以跳过。题目是我们自己写的，没经过量表验证。题后的研究供延伸阅读，不用来给答案定分。</p>
            <p>在概率实验里，换一组条件，看看结果会变多少。各题之间可能有关联，推算不代表全人类的比例，也不能用来诊断心理健康。</p>
            <Link href="/agreement" className={s.book}>用户协议 <ChevronRight size={16}/></Link>
          </>}</article>
        </section>}
      </main>
    </div>
    {toast && <div role="status" className={s.toast}>{toast}</div>}
    <dialog ref={dialog} aria-label="重新测试" className={s.dialog} onClose={() => setModal('')}>
      <button className={s.x} onClick={() => dialog.current.close()} aria-label="关闭"><X size={20}/></button>
        <h2>重新测试？</h2><p>本次未保存的回答会清空。已保存的记录不受影响。</p>
        <button className={s.primary} onClick={restart}>重新开始</button>
    </dialog>
  </div>
}
