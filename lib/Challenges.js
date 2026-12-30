import { useState } from 'react'
import { ArrowRight, Check, Circle, Triangle, Undo2 } from 'lucide-react'
import { availability, cards, colors, conflict, matches, players, rule, shapes, slots } from './challenges.mjs'
import RoutePuzzle from './RoutePuzzle'
import s from './challenges.module.css'

function Schedule({ onAttempt, onFinish }) {
  const [changed, change] = useState(false)
  const [order, arrange] = useState([])
  const [error, setError] = useState('')
  const [done, finish] = useState(false)
  function submit() {
    const problem = conflict(order,changed)
    if (problem) { setError(problem); return }
    if (!changed) {
      change(true)
      arrange([])
    } else { finish(true); onFinish() }
  }
  return <div className={s.task}>
    <p className={s.alert} role="status">{done ? '三个人都能按时来练琴了。' : changed ? '阿哲临时有事，只能 14:00 来。请重新安排。' : '每个人只来一次。下面是他们有空的时间。'}</p>
    <div className={s.players}>{availability(changed).map((times,i) => <button type="button"
      disabled={done || order.includes(i)} key={i} onClick={() => {
        if (changed && !order.length) onAttempt()
        setError('')
        arrange([...order,i])
      }}><b>{players[i]}</b><span>{times.length === 3 ? '都可以' : times.map(t => slots[t]).join(' 或 ')}</span>
      {order.includes(i) ? <Check size={17}/> : <ArrowRight size={17}/>}</button>)}</div>
    <div className={s.slots}>{slots.map((time,i) => <div key={time} data-active={order.length===i}>
      <time>{time}</time><b>{players[order[i]] || '—'}</b></div>)}</div>
    {error && <div role="alert" className={s.warning}>{error}</div>}
    {!done && <div className={s.controls}>
      <button disabled={!order.length} onClick={() => {arrange(order.slice(0,-1)); setError('')}}><Undo2 size={16}/>撤回</button>
      {error && <button onClick={() => {arrange([]);setError('')}}>重排</button>}
      <button className={s.send} disabled={order.length !== 3} onClick={submit}>确认安排</button>
    </div>}
  </div>
}

function Tile({ color, shape }) {
  const Icon = shape ? Triangle : Circle
  return <span className={s.tile}><Icon aria-hidden="true" color={color ? '#cb501e' : '#4056de'} fill="currentColor" size={38}/>{colors[color]}{shapes[shape]}</span>
}
function SortCards({ onAttempt, onFinish }) {
  const [step, setStep] = useState(0)
  const [error, setError] = useState(false)
  if (step === cards.length) return <p className={s.alert} role="status">六张卡都分好了。</p>
  const [color,shape] = cards[step]
  const by = rule(step) ? '形状' : '颜色'
  function put(pile) {
    if (step === 3) onAttempt()
    if (!matches(step,pile)) { setError(true); return }
    setStep(step+1)
    setError(false)
    if (step + 1 === cards.length) onFinish()
  }
  return <div className={s.task}>
    <div aria-live="polite" aria-atomic="true">
      <p className={s.alert}>{step+1} / 6　{step === 3 ? '换规则了，' : ''}按{by}分</p>
      <Tile color={color} shape={shape}/>
    </div>
    <div className={s.piles}>{[0,1].map(pile =>
      <button key={pile} onClick={() => put(pile)}><Tile color={pile} shape={pile}/></button>)}</div>
    {error && <div role="alert" className={s.warning}>再看一眼，这次只看{by}。</div>}
  </div>
}

export default function Challenge({ id, ...props }) {
  if (id === 'route') return <RoutePuzzle {...props}/>
  if (props.completed) return <p role="status" className={s.alert}>{id === 'schedule' ? '三个人都能按时来练琴了。' : '六张卡都分好了。'}</p>
  return id === 'schedule' ? <Schedule {...props}/> : <SortCards {...props}/>
}
