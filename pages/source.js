import Head from 'next/head'
import { useState } from 'react'
import { ArrowLeft, Code2, Copy, Check } from 'lucide-react'
import fs from 'node:fs/promises'
import path from 'node:path'
import s from '../lib/source.module.css'

// Keep the public list explicit. No request parameter is used as a path.
export async function getStaticProps() {
  const files = [
    ['题目与判定', 'lib/model.mjs'],
    ['问卷与简答标准', 'pages/index.js'],
    ['送信挑战', 'lib/RoutePuzzle.js'],
    ['概率与统计', 'lib/experiment.mjs'],
    ['研究参照', 'lib/references.mjs'],
    ['社会关系论文', 'lib/papers-social.mjs'],
    ['学习与判断论文', 'lib/papers-learning.mjs'],
    ['概率实验', 'lib/Experiment.js'],
    ['协议与记录', 'lib/Records.js'],
    ['本地加密', 'lib/vault.mjs'],
    ['保存与删除', 'pages/api/record.js'],
    ['匿名提交', 'pages/api/contribute.js'],
    ['统计查询', 'pages/api/stats.js'],
    ['定期清理', 'pages/api/cleanup.js'],
    ['数据库', 'server/db.mjs'],
    ['清理计划', 'vercel.json']
  ]
  const sources = await Promise.all(files.map(async ([label, name]) => ({
    label, name, text: await fs.readFile(path.join(process.cwd(), name), 'utf8')
  })))
  return { props: { sources } }
}

export default function Source({ sources }) {
  const [active, select] = useState(0)
  const [copied, setCopied] = useState('')
  const file = sources[active]
  async function copy() {
    try { await navigator.clipboard.writeText(file.text); setCopied(file.name) }
    catch {
      const range = document.createRange()
      range.selectNodeContents(document.querySelector('code'))
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
    }
  }
  return <main className={s.page} lang="zh-CN">
    <Head><title>源码 · 人类观察室</title></Head>
    <header><a href="/"><ArrowLeft size={17}/>返回测试</a><h1><Code2/>实验源码</h1></header>
    <section>
      <nav aria-label="源文件">{sources.map(({label,name},i) =>
        <button key={name} aria-pressed={active === i} onClick={()=>{ select(i);setCopied('') }}>{label}</button>)}</nav>
      <article>
        <div><strong>{file.name}</strong><button onClick={copy}>{copied === file.name ? <><Check size={15}/>已复制</> : <><Copy size={15}/>复制</>}</button></div>
        <pre key={file.name} tabIndex={0}><code>{file.text}</code></pre>
      </article>
    </section>
  </main>
}
