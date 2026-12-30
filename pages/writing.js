import { useState } from 'react'
import Head from 'next/head'
import { ArrowLeft, ArrowRight, ArrowUpRight, Star } from 'lucide-react'
import { drafts } from '../lib/drafts.mjs'
import Footnote from '../lib/Footnote'
import s from '../lib/normal.module.css'
import w from '../lib/writing.module.css'

const number = i => String(i + 1).padStart(2,'0')

export default function Writing() {
  const [i, set] = useState(0)
  const [answer, choose] = useState(null)
  const d = drafts[i]
  function show(index) { set(index); choose(null) }
  return <main className={s.page} lang="zh-CN">
    <Head><title>第一题的十种问法 · 人类观察室</title><meta name="robots" content="noindex"/></Head>
    <div className={s.wrap}>
      <section className={s.quiz}>
        <div className={s.progressHeader}><a href="/" className={w.back}><ArrowLeft size={17}/>返回测试</a><b>{number(i)} / 10</b></div>
        <div className={w.tabs}>{drafts.map((d,j)=><button key={j} onClick={()=>show(j)} aria-pressed={i===j}>{number(j)}</button>)}</div>
        <div className={w.meta}>
          <a href={d.url + d.lines} target="_blank" rel="noreferrer">{d.name}<ArrowUpRight size={17}/></a>
          <span><Star size={14}/>{d.stars.toLocaleString('en-US')} · {d.forks} forks</span>
          <small>最近更新于 {d.updated}</small>
        </div>
        <div className={s.sheet}>
          <div className={s.kicker}><span/>第 1 题</div>
          <h1>{d.title}</h1><p className={s.hint}>{d.hint}</p>
          <div className={s.options}>{d.options.map((option,j)=><button key={j} aria-pressed={answer===j} onClick={()=>choose(j)}>
            <b>{'ABCD'[j]}</b>{option}
          </button>)}</div>
          <div className={s.nav}>
            <button className={s.link} disabled={i===0} onClick={()=>show(i-1)}><ArrowLeft size={16}/>上一版</button>
            <button className={s.primary} onClick={()=>show((i+1)%10)}>{i===9?'回到第一版':'下一版'}<ArrowRight size={16}/></button>
          </div>
        </div>
        <aside className={w.explain}>
          <a href={d.url + d.lines} target="_blank" rel="noreferrer">{d.rule}<ArrowUpRight size={15}/></a>
          <p>{d.reason}</p>
          <p>{d.drawback}</p>
        </aside>
        <Footnote id="correct"/>
      </section>
    </div>
  </main>
}
