import { useState } from 'react'
import { ArrowUpRight, BookOpen, ChevronDown, Shuffle } from 'lucide-react'
import { papers } from './papers.mjs'
import s from './normal.module.css'

export default function Footnote({ id, start = 0, reveal = false }) {
  const [offset, next] = useState(0)
  const [expanded, toggle] = useState(false)
  const list = papers[id]
  if (!list?.length) return null
  const index = (start + offset) % list.length
  const { authors, year, title, note, sample, doi, evidence, locator } = list[index]
  const show = reveal || expanded
  return <aside className={s.research} aria-label="相关研究">
    <div className={s.paperHeading}>
      {reveal ? <span><BookOpen size={16}/>{authors}（{year}）</span> :
        <button onClick={()=>toggle(v=>!v)} aria-expanded={expanded}><BookOpen size={16}/>相关研究 · {list.length} 篇<ChevronDown size={15}/></button>}
      {show && <button aria-label="换一篇研究" title="换一篇研究" onClick={()=>next(n=>n+1)}><Shuffle size={15}/>换一篇</button>}
    </div>
    {show && <div aria-live="polite" key={index}>
      {!reveal && <small>{authors}（{year}）</small>}
      <p>{note}</p>
      <details>
        <summary>{sample}<ChevronDown size={14}/></summary>
        <a href={'https://doi.org/' + doi} target="_blank" rel="noopener noreferrer">
          <cite lang="en">{title}</cite><ArrowUpRight size={15}/>
        </a>
        <a href={evidence} target="_blank" rel="noopener noreferrer">核对数据 · {locator}<ArrowUpRight size={14}/></a>
      </details>
    </div>}
  </aside>
}
