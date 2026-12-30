import { useState } from 'react'
import { Flag, Mail, RotateCcw, Undo2, Check, Construction } from 'lucide-react'
import s from './normal.module.css'

const start = 5
const goal = 9
const firstRoad = [start]
const adjacent = (a, b) => Math.abs(a % 5 - b % 5) + Math.abs(Math.floor(a / 5) - Math.floor(b / 5)) === 1

export default function RoutePuzzle({ completed, onAttempt, onFinish }) {
  const [path, setPath] = useState(firstRoad)
  const [closed, setClosed] = useState(null)
  const arrived = path.at(-1) === goal
  function move(cell) {
    const next = [...path, cell]
    setPath(next)
    if (closed !== null && path.length === 1) onAttempt()
    if (closed !== null && cell === goal) onFinish()
  }
  if (completed && !arrived) return <p className={s.tip}>两轮都已送达。可继续下一题。</p>
  return <div className={s.puzzle}>
    <p role="status">{completed ? '两封信都送到了！' : arrived ? '第一封已送达，出发前请看新的路况。' :
      closed === null ? '第 1 轮 · 从小旗走到信封' : '第 2 轮 · 上次走过的一格封闭了，请换条路'}</p>
    <div className={s.grid}>
      {Array.from({ length: 15 }, (_, i) => {
        const index = path.indexOf(i)
        const blocked = i === closed
        const allowed = !arrived && !blocked && index < 0 && adjacent(path.at(-1), i)
        const caption = blocked ? '施工' : i === start ? '起点' : i === goal ? '邮局' : index >= 0 ? '第' + index + '步' : '道路'
        return <button key={i} disabled={!allowed} aria-label={`第${Math.floor(i / 5) + 1}行第${i % 5 + 1}列，${caption}`}
          className={blocked ? s.closed : index >= 0 ? s.walked : i === goal ? s.goal : ''} onClick={() => move(i)}>
          {blocked ? <Construction/> : i === start ? <Flag/> : i === goal ? <Mail/> : index >= 0 ? index : allowed ? '+' : '·'}
        </button>
      })}
    </div>
    {arrived ? completed ? <span className={s.row}><Check size={18}/> 已完成</span> :
      <button className={s.primary} onClick={() => { setClosed(path[Math.floor(path.length / 2)]); setPath(firstRoad) }}>查看路况，开始第 2 轮</button> :
      <div className={s.row}>
        <button disabled={path.length < 2} onClick={() => setPath(path.slice(0, -1))}><Undo2 size={16}/> 撤回</button>
        <button disabled={path.length < 2} onClick={() => setPath(firstRoad)}><RotateCcw size={16}/> 重走本轮</button>
      </div>}
  </div>
}
