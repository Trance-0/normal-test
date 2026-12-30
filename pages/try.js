import Head from 'next/head'
import Link from 'next/link'
import { useState } from 'react'
import { ArrowLeft, ArrowUpRight, RotateCcw } from 'lucide-react'
import { useRouter } from 'next/router'
import { activities } from '../lib/challenges.mjs'
import Challenge from '../lib/Challenges'
import PreviewShare from '../lib/PreviewShare'
import { trialIndex, trials } from '../lib/previewTabs.mjs'
import s from '../lib/normal.module.css'
import w from '../lib/writing.module.css'

function Demo({ activity }) {
  const [finished, setFinished] = useState(false)
  const [run, setRun] = useState(0)
  return <>
    <div className={s.sheet}>
      <div className={s.kicker}><span/>互动题试玩</div>
      <h1>{activity.title}</h1>
      <p className={s.hint}>{activity.hint}</p>
      <Challenge key={run} id={activity.id} completed={finished} onAttempt={()=>{}} onFinish={()=>setFinished(true)}/>
      <div className={s.nav}>
        <button className={s.link} onClick={() => {setFinished(false); setRun(n=>n+1)}}><RotateCcw size={15}/>再试一次</button>
        <span className={s.hint}>试玩不计入答卷</span>
      </div>
    </div>
    <article className={s.group}>
      <h2>这道题能看出什么？</h2>
      <p>{activity.focus}</p>
      <p>{activity.limit}</p>
      <p className={s.tip}>{activity.method}</p>
      <a className={s.book} style={{display:'inline-flex',alignItems:'center',gap:4}} href={activity.url} target="_blank" rel="noreferrer">{activity.source}<ArrowUpRight size={16}/></a>
      {activity.id === 'route' && <p>送信是自编题。先前引用的 <a style={{textDecoration:'underline'}} href="https://doi.org/10.1038/ncomms14652" target="_blank" rel="noreferrer">Javadi 等（2017）</a>让 24 人看伦敦街景录像，在路口选方向。该研究没有测试这张地图，也没有测量受挫后的恢复能力。</p>}
    </article>
  </>
}

export default function TryChallenges({ task }) {
  const router = useRouter()
  const index = trialIndex(task, router.query.task)
  const current = activities[index]
  return <main className={s.page} lang="zh-CN">
    <Head><title>{current.title + ' · 互动题试玩 · 人类观察室'}</title></Head>
    <div className={s.wrap}><section className={s.quiz}>
      <div className={s.progressHeader+' '+w.trialHeader}>
        <Link aria-label="返回测试" href="/"><ArrowLeft size={20}/></Link>
        <nav aria-label="试玩题目" className={s.switcher+' '+w.trials}>
          {trials.map(({id,path,label}) => <Link key={id} href={path} scroll={false}
            aria-current={id===current.id?'page':undefined}>{label}</Link>)}
        </nav>
        <PreviewShare path={trials[index].path}/>
      </div>
      <Demo key={current.id} activity={current}/>
    </section></div>
  </main>
}
