import { useState } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, ArrowUpRight, Star } from 'lucide-react'
import { drafts } from '../lib/drafts.mjs'
import Footnote from '../lib/Footnote'
import PreviewShare from '../lib/PreviewShare'
import { versions } from '../lib/previewTabs.mjs'
import s from '../lib/normal.module.css'
import w from '../lib/writing.module.css'

function Draft({ i }) {
  const [answer, choose] = useState(null)
  const d = drafts[i]
  const next = versions[i+1] ?? versions[0]
  return <>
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
        {i===0 ? <button className={s.link} disabled><ArrowLeft size={16}/>上一版</button> :
          <Link href={versions[i-1].path} className={s.link} scroll={false}><ArrowLeft size={16}/>上一版</Link>}
        <Link href={next.path} className={s.primary} scroll={false}>{next===versions[0]?'回到第一版':'下一版'}<ArrowRight size={16}/></Link>
      </div>
    </div>
    <aside className={w.explain}>
      <a href={d.url + d.lines} target="_blank" rel="noreferrer">{d.rule}<ArrowUpRight size={15}/></a>
      <p>{d.reason}</p>
      <p>{d.drawback}</p>
    </aside>
    <Footnote id="correct"/>
  </>
}

export default function Writing({ draft = versions[0].id }) {
  const i = versions.findIndex(tab => tab.id === draft)
  return <main className={s.page} lang="zh-CN">
    <Head><title>{'第 '+draft+' 版 · 第一题的十种问法 · 人类观察室'}</title><meta name="robots" content="noindex"/></Head>
    <div className={s.wrap}>
      <section className={s.quiz}>
        <div className={s.progressHeader}>
          <Link href="/" className={w.back}><ArrowLeft size={17}/>返回测试</Link>
          <b>{draft} / {versions.length}</b>
          <PreviewShare path={versions[i].path}/>
        </div>
        <nav className={w.tabs} aria-label="问法版本">
          {versions.map(({id,path,label}) => <Link key={id} href={path} scroll={false}
            aria-current={id===draft?'page':undefined}>{label}</Link>)}
        </nav>
        <Draft key={draft} i={i}/>
      </section>
    </div>
  </main>
}
