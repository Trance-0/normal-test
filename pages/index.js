import Head from 'next/head'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronRight, ChartNoAxesColumn, Code2, Copy, Eye, FileText, HelpCircle, History as HistoryIcon, ListChecks, Menu, PencilLine, RotateCcw, Share2, X } from 'lucide-react'
import { activeQuestions, report, shareSummary } from '../lib/model.mjs'
import RoutePuzzle from '../lib/RoutePuzzle'
import { Agreement, History, SavePanel } from '../lib/Records'
import Footnote from '../lib/Footnote'
import Experiment from '../lib/Experiment'
import s from '../lib/normal.module.css'

const title = '「正常人」测试'
const digits = n => String(n).padStart(2, '0')
const labels = { record: '经历回顾', observed: '现场完成', discuss: '值得再聊', unknown: '暂时未知', private: '私人笔记' }
const outcomes = {
  correct: 0, hobby: 1, curiosity: 1, education: 1, solve: 1, value: 1, trust: 3, group: 0, contact: 1, open: 1,
  decision: 2, blindspot: 0, odds: 1, cost: 2, coping: 0, boundary: 1,
}
const sample = { ...Object.fromEntries(Object.entries(outcomes).map(([k, choice]) => [k, { choice }])), route: { completed: true } }

const criteria = {
  correct: '我主动更正了这个误会。',
  hobby: '我试过自己的新做法，或把以前的经验用到了新爱好里。',
  curiosity: '我查过资料、请教过别人或亲自做了尝试。',
  education: '我跟着大学开设的课程学完了至少一个单元。',
  solve: '没人指定工具或提示办法，我自己想了办法，并确认帮对方解决了原本卡住的问题。',
  value: '有人实际用过我的技能或成果。',
  trust: '对方明确答应过，或实际接手过重要事务。',
  group: '有人自愿再次参与、继续联系或表达了对我的认可。',
  contact: '我找到了原本不认识的人，并直接和对方沟通过。',
  open: '我曾主动与新人交流，或接受了认识新人的邀请。',
  decision: '我对比过不同结果、查过失败案例，或算过概率和风险。',
  blindspot: '我发现了原先完全没想到的因素，并查证过它是否有影响。',
  coping: '我曾留时间休息、寻求支持或尝试其他调节方法。',
  boundary: '我接受了朋友的拒绝，或在事后道歉并改变了做法。',
}

const essayHints = {
  correct: '比如，朋友把别人的好点子记到了你头上。回想过去一年里的一次经历。',
  decision: '比如报一门长期课程、加入一个项目或搬家。你当时查了什么？',
}

function ModeSwitch({ mode, setMode }) {
  return <div className={s.switcher} role="group" aria-label="作答方式">
    {[[ListChecks, 'choice', '选择题'], [PencilLine, 'essay', '简答题']].map(([Icon, key, label]) =>
      <button key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>
        <Icon size={17}/>{label}
      </button>)}
  </div>
}

function Cover({ start, preview, resume, mode, setMode, experiment }) {
  return <>
    <div className={s.hero}>
      <div className={s.intro}>
        <div className={s.kicker}><span/> 一场关于「平常」的实验</div>
        <h1>你是个<br/><em>「正常人」</em>吗<span>？</span></h1>
        <p>每一条看起来都很平常。放在一起呢？</p>
        <ModeSwitch mode={mode} setMode={setMode}/>
        <div className={s.actions}>
          <button className={s.primary} onClick={start}>{resume ? '继续答题' : '开始测试'} <ArrowRight/></button>
          <button className={s.link} onClick={preview}>示例报告 <ArrowUpRight size={18}/></button>
        </div>
      </div>
      <img className={s.art} src="/normal-friends.svg" alt="举着放大镜观察伙伴的黄色小花，身旁是蓝色和橘色的小伙伴" width="560" height="470"/>
    </div>
    <button className={s.lab} onClick={experiment}>
      <span className={s.labIcon}><ChartNoAxesColumn/></span>
      <span>概率实验</span>
      <strong>一万人里，有几个「正常人」？</strong>
      <span className={s.labDots} aria-hidden="true">{Array.from({ length: 36 }, (_, i) => <i key={i}/>)}</span>
      <ArrowUpRight size={24}/>
    </button>
  </>
}

function Question({ q, index, total, answer, update, back, next, mode, setMode }) {
  const [lesson, setLesson] = useState(false)
  const essay = !q.type && mode === 'essay'
  const unfinished = q.type === 'route' && answer.attempted && !answer.completed
  const ready = essay ? answer.note?.trim() && answer.essayOutcome !== undefined :
    answer.choice != null || answer.completed || unfinished || (q.type === 'reflection' && answer.note?.trim())
  const skip = () => next(true)
  return <section className={s.quiz}>
    <div className={s.progressHeader}>
      <button onClick={back}><ArrowLeft size={17}/>{index ? '上一题' : '返回首页'}</button>
      <b>{digits(index + 1)} <span>/ {digits(total)}</span></b>
    </div>
    <div className={s.progress}><div style={{ width: (index + 1) / total * 100 + '%' }}/></div>
    <div className={s.sheet}>
      {q.type ? <div className={s.kicker}><span/>{({ math: '动手算一算', route: '互动挑战', reflection: '私人回顾' })[q.type]}</div> :
        <ModeSwitch mode={mode} setMode={setMode}/>}
      <h1>{q.title}</h1>
      <p className={s.hint}>{essay && essayHints[q.id] || q.hint}</p>
      {q.lesson && <>
        <button className={s.book} aria-expanded={lesson} onClick={() => setLesson(!lesson)}><BookOpen size={18}/>{lesson ? '收起例子' : '先看一个例子'}</button>
        {lesson && <p className={s.tip}>{q.lesson}</p>}
      </>}
      {q.type === 'route' && <RoutePuzzle completed={answer.completed}
        onAttempt={() => update({ attempted: true })} onFinish={() => update({ completed: true })}/>}
      {q.options && !essay && <div className={s.options} role="group" aria-label="选择一个最符合的选项">
        {q.options.map(({ label }, i) => <button key={label} aria-pressed={answer.choice === i}
          onClick={() => update({ choice: i })}><b>{'ABCD'[i]}</b><span>{label}</span>{answer.choice === i && <Check size={19}/>}</button>)}
      </div>}
      {(essay || q.type === 'reflection') && <div className={s.note}>
        <textarea aria-label="简答内容" rows={4} value={answer.note || ''} placeholder={q.note || '只写发生过的事，省去姓名和私密细节。'} maxLength={300}
          onChange={e => update({ note: e.target.value, essayOutcome: undefined })}/>
        <small>{answer.note?.length || 0} / 300</small>
        {essay && answer.note?.trim() && <div className={s.check} role="group" aria-label="核对经历">
          <p>{criteria[q.id]}</p>
          {[[1,'符合'], [0,'不符合'], [null,'不确定']].map(([value,label]) =>
            <button key={label} aria-pressed={answer.essayOutcome === value}
              onClick={() => update({ essayOutcome: value })}>{label}</button>)}
        </div>}
      </div>}
      <div className={s.nav}>
        <button className={s.link} onClick={skip}>{answer.note ? '清空并跳过' : index === total - 1 ? '跳过，查看报告' : '跳过'}</button>
        <button className={s.primary} disabled={!ready} onClick={() => next(false)}>{unfinished ? '记为未完成' : index + 1 === total ? '查看报告' : '下一题'}<ArrowRight size={20}/></button>
      </div>
    </div>
    <Footnote id={q.id}/>
  </section>
}

function Results({ answers, mode, demo, saved, close, start, reset, edit, copy, openAgreement }) {
  const entries = report(answers)
  const groups = Object.keys(labels).map(code => [code, entries.filter(item => item.status === code)])
  const count = entries.filter(item => item.status === 'record' || item.status === 'observed').length
  const [showCopy, setShowCopy] = useState(false)
  const lines = shareSummary(entries)
  const excerpt = [title + ' · 我的观察摘要', ...lines, '只代表本次答题，欢迎交流自己的故事。'].join('\n')
  return <section className={s.quiz}>
    <button className={s.link} onClick={close}><ArrowLeft size={17}/>{saved ? '我的记录' : demo ? '返回首页' : '回看答题'}</button>
    <div className={s.report}>
      <div className={s.kicker}><span/>{demo ? '示例报告 · 虚构作答' : saved ? '历史记录' : '本次测试'}</div>
      <h1>{demo ? '一份观察报告' : '你的观察报告'}</h1>
      <p>{!count ? '这次可参考的记录还不多。' :
        '生活经历 ' + groups[0][1].length + ' 项 · 现场完成 ' + groups[1][1].length + ' 项'}</p>
    </div>
    {!demo && !saved && <SavePanel answers={answers} mode={mode} openAgreement={openAgreement}/>}
    {groups.map(([code, list]) => {
      if (!list.length || (code === 'private' && !answers.setback?.note)) return null
      return <div key={code} className={s.group}>
        <h2><i data-status={code}/>{labels[code]} <small>{digits(list.length)}</small></h2>
        {list.map(item => <details key={item.id} open={code === 'discuss' || undefined}>
          <summary>{item.name}<ChevronRight size={17}/></summary>
          <p>{item.detail}</p>
          {answers[item.id]?.note && <p className={s.tip}>{answers[item.id].note}</p>}
          {!demo && !saved && <button className={s.book} onClick={() => edit(item.id)}>回到这道题 <ArrowUpRight size={16}/></button>}
        </details>)}
      </div>
    })}
    {demo ? <button className={s.primary} onClick={start}>自己试一试 <ArrowRight size={20}/></button> :
      <>
        {lines.length > 0 && <button className={s.primary} onClick={() => setShowCopy(!showCopy)}><Eye size={18}/> {showCopy ? '收起摘要' : '预览分享摘要'}</button>}
        {showCopy && <div className={s.sheet}><p className={s.tip}>{excerpt}</p><button className={s.book} onClick={() => copy(excerpt)}><Copy size={16}/> 复制以上文字</button></div>}
        {!saved && <button className={s.clear} onClick={reset}><RotateCcw size={16}/> 重新测试</button>}
      </>}
    <Experiment/>
  </section>
}

export default function NormalTest() {
  const [screen, setScreen] = useState('home')
  const [mode, setMode] = useState('choice')
  const [priorScreen, setPriorScreen] = useState('home')
  const [saved, setSaved] = useState(null)
  const [menu, setMenu] = useState(false)
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState({})
  const [modal, setModal] = useState('')
  const [toast, setToast] = useState('')
  const dialog = useRef(null)
  const timer = useRef()
  const list = activeQuestions(answers)
  const q = list[index]
  const resume = index > 0 || Object.keys(answers).length > 0
  function go(target) {
    setMenu(false)
    setScreen(target)
    if (target !== 'saved') setSaved(null)
  }
  const start = () => go('test')
  const home = () => go('home')
  function showPage(target) {
    if (!['lab','history','saved'].includes(screen)) setPriorScreen(screen)
    go(target)
  }
  function openModal(name) {
    setMenu(false)
    setModal(name)
  }
  function revisit(position) {
    const target = list[position]
    if (!target) return
    const existing = answers[target.id]
    if (existing && !target.type) setMode(existing.note ? 'essay' : 'choice')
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
    const nextAnswers = { ...answers }
    if (skip) delete nextAnswers[q.id]
    else if (!q.type) {
      const {choice, note, essayOutcome} = nextAnswers[q.id]
      nextAnswers[q.id] = mode === 'essay' ? {note, essayOutcome} : {choice}
    }
    setAnswers(nextAnswers)
    if (index + 1 >= activeQuestions(nextAnswers).length) setScreen('result')
    else {
      const target = activeQuestions(nextAnswers)[index + 1]
      const existing = nextAnswers[target.id]
      if (existing && !target.type) setMode(existing.note ? 'essay' : 'choice')
      setIndex(index + 1)
    }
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
    const { origin, pathname } = window.location
    copy(origin + pathname, '测试链接已复制')
  }
  return <div className={s.page} lang="zh-CN">
    <Head><title>{title} · 人类观察室</title><meta name="description" content="和朋友一起，从真实经历和动手小题里看看彼此如何思考和相处。"/></Head>
    <div className={s.wrap}>
      <header className={s.header} onKeyDown={e => { if (e.key === 'Escape') setMenu(false) }}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false) }}>
        <button className={s.brand} onClick={home}>
          <svg width="37" height="37" viewBox="-24 -24 48 48" aria-hidden="true">
            {Array.from({ length: 8 }, (_, i) => <ellipse key={i} fill="currentColor" ry="13" rx="7.4" cy="-10" transform={`rotate(${i * 45})`}/>)}
            <path stroke="white" strokeWidth="3.2" strokeLinecap="round" fill="none" d="M-5-6v4M5-6v4M-7 4q7 9 14 0"/>
          </svg>人类观察室
        </button>
        <button className={s.menu} aria-expanded={menu} aria-controls="nav" aria-label="菜单" onClick={() => setMenu(!menu)}>
          {menu ? <X/> : <Menu/>}
        </button>
        <nav id="nav" aria-label="主导航" className={s.links} data-open={menu}>
          <button onClick={() => showPage('lab')}><ChartNoAxesColumn size={17}/>概率实验</button>
          <button onClick={() => showPage('history')}><HistoryIcon size={17}/>我的记录</button>
          <button onClick={() => openModal('info')}><HelpCircle size={17}/>测试说明</button>
          <button onClick={() => openModal('agreement')}><FileText size={17}/>用户协议</button>
          <a href="/source" target="_blank" rel="noopener noreferrer"><Code2 size={18}/>源码</a>
        </nav>
        <button className={s.share} onClick={share}><Share2 size={16}/>分享</button>
      </header>
      <main id="normal-content" className={s.main} tabIndex={-1}>
        {screen === 'home' && <Cover start={start} preview={() => go('demo')} resume={resume} mode={mode} setMode={setMode} experiment={() => showPage('lab')}/>}
        {screen === 'test' && <Question key={q.id} q={q} mode={mode} setMode={setMode} index={index} total={list.length} answer={answers[q.id] || {}}
          update={patch => setAnswers(current => ({ ...current, [q.id]: { ...current[q.id], ...patch } }))}
          back={() => index ? revisit(index - 1) : home()} next={next}/>}
        {['history', 'lab'].includes(screen) && <section className={screen === 'lab' ? s.quiz + ' ' + s.labPage : s.quiz}>
          <button className={s.link} onClick={() => go(priorScreen)}><ArrowLeft size={17}/>返回</button>
          {screen === 'lab' ? <Experiment/> :
            <><h1>我的记录</h1><History onOpen={data => { setSaved(data); go('saved') }}/></>}
        </section>}
        {['result', 'demo', 'saved'].includes(screen) && <Results key={screen} demo={screen === 'demo'} saved={screen === 'saved'}
          answers={screen === 'demo' ? sample : saved?.answers || answers} mode={saved?.mode || mode}
          close={screen === 'demo' ? home : saved ? () => go('history') : start} start={start} copy={copy} reset={() => openModal('reset')}
          openAgreement={() => openModal('agreement')}
          edit={id => revisit(list.findIndex(item => item.id === id))}/>}
      </main>
    </div>
    {toast && <div role="status" className={s.toast}>{toast}</div>}
    <dialog ref={dialog} aria-label={modal === 'agreement' ? '用户协议' : modal === 'reset' ? '重新测试' : '测试说明'} className={s.dialog} onClose={() => setModal('')}>
      <button className={s.x} onClick={() => dialog.current.close()} aria-label="关闭"><X size={20}/></button>
      {modal === 'reset' ? <>
        <h2>重新测试？</h2><p>本次未保存的回答会清空。已保存的记录不受影响。</p>
        <button className={s.primary} onClick={() => { setAnswers({}); setIndex(0); home(); dialog.current.close() }}>重新开始</button>
      </> : modal === 'agreement' ? <Agreement/> : <>
        <h2>什么叫「正常」？</h2>
        <p>我们常说，想认识几个正常人。可真要说清楚，什么样的人算正常？</p>
        <p>把那些看似平常的要求一条条列出来，我才发现，能同时做到这些，已经很了不起了。</p>
        <p>你可以选出最接近的经历，也可以写下来，再自己核对。没遇过、不想答，都可以跳过。简答文字不会自动评分。每题下方都附了一篇相关论文，供你延伸阅读。题目由我们编写，未经量表验证。</p>
        <p>概率实验里，你可以增减条件，看看结果会变多少。这是一组个人交友偏好，不能用来诊断心理健康或估算全人类的比例。</p>
        <button className={s.book} onClick={() => openModal('agreement')}>用户协议 <ChevronRight size={16}/></button>
      </>}
    </dialog>
  </div>
}
