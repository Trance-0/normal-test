import { ArrowUpRight, BookOpen, ChevronDown } from 'lucide-react'
import { papers } from './papers.mjs'
import s from './normal.module.css'

export default function Footnote({ id }) {
  const { authors, year, title, note, doi } = papers[id]
  return <details className={s.footnote}>
    <summary><BookOpen size={15}/>相关论文 · {authors}（{year}）<ChevronDown size={14}/></summary>
    <p>{note}</p>
    <a href={'https://doi.org/' + doi} target="_blank" rel="noopener noreferrer">
      <cite lang="en">{title}</cite><ArrowUpRight size={15}/>
    </a>
  </details>
}
