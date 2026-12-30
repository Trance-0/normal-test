import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowRight, Check, ChevronRight, Copy, KeyRound, RefreshCw, Trash2 } from 'lucide-react'
import { getKeys, metadata, MissingRecordError, remove, renew, reportSession, restore, subscribeRecords, timeRemaining, VaultError } from './vault.mjs'
import { threshold } from './experiment.mjs'
import { picked } from './answers.mjs'
import s from './records.module.css'

const message = e => e instanceof VaultError ? e.message : '操作未确认，请检查网络后重试。'
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect
const voteMessages = {
  previous:'同一浏览器 30 天内只能提交一次统计',
  counted:'已计入匿名统计',
  duplicate:'已有提交，本次未重复计入',
}
const deletionMessages = {
  withdrawn:'已删除本机和云端记录，关联的统计也已撤回。',
  deleted:'已删除本机和云端记录，这份答卷未关联统计。',
  absent:'云端记录已过期或已删除，本机密钥已移除。',
}

function CopyKey({ secret }) {
  const [state, setState] = useState('')
  const field = useRef(null)
  const trigger = useRef(null)
  useEffect(() => {
    if (state) {
      field.current?.focus({preventScroll: true})
      field.current?.select()
    }
  }, [state])
  function hide() {
    setState('')
    trigger.current?.focus({preventScroll:true})
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(secret)
      setState('copied')
    } catch { setState('select') }
    field.current?.select()
  }
  return <div className={s.keyTools} data-expanded={!!state}>
    <button ref={trigger} type="button" onClick={copy} aria-live="polite" aria-expanded={!!state}>
      {state === 'copied' ? <><Check size={16}/>已复制</> : <><Copy size={16}/>复制密钥</>}
    </button>
    {state && <>
      <button type="button" onClick={hide}>收起</button>
      <textarea className={s.keyField} ref={field} aria-label="答卷密钥" readOnly rows={2}
        value={secret} spellCheck={false} autoComplete="off" dir="ltr"
        onFocus={e => e.currentTarget.select()} onClick={e => e.currentTarget.select()}
        onKeyDown={e => { if (e.key === 'Escape') hide() }}/>
      {state === 'select' && <small role="status">密钥已选中，请手动复制。</small>}
    </>}
  </div>
}

export function SavePanel({ answers, mode, openAgreement, onHistory, session = answers }) {
  const store = reportSession(session)
  const {save,vote,busy} = useSyncExternalStore(store.subscribe,store.snapshot,store.snapshot)
  const {record,voted,error} = store.read(answers)
  const eligible = Object.keys(picked(answers)).length > 0
  const hasAnswer = Object.keys(answers).length > 0
  const willSave = save && !record && hasAnswer
  const willVote = vote && !voted && eligible
  useBeforePaint(() => {
    const sync = () => store.sync(answers)
    sync()
    return subscribeRecords(sync)
  }, [store,answers,busy])
  if (!hasAnswer) return null
  return <section className={s.panel} aria-label="保存与统计">
    <div aria-live="polite">
      {record ? <div className={s.success}>
        <Check size={18}/>{record.remembered ? onHistory ? '已保存' : '已存入「我的记录」' : '已加密保存，本机未能记住密钥，请立即备份'}
        {onHistory && <button type="button" onClick={onHistory}>我的记录 <ChevronRight size={15}/></button>}
        <CopyKey secret={record.key}/>
        {record.expires && <small className={s.expiry}>云端到期 <time dateTime={record.expires}>{dateTime(record.expires)}</time></small>}
      </div> : <label className={s.option}>
        <input type="checkbox" disabled={busy} checked={save} onChange={e => store.select('save',e.target.checked)}/>
        <span>保存这份答卷<small>在本机加密后上传，保留 30 天，可续存。密钥留在本机。</small></span>
      </label>}
      {voted ? <div className={s.success}><Check size={18}/>{voteMessages[voted]}</div> :
        eligible && <label className={s.option}>
          <input type="checkbox" disabled={busy} checked={vote} onChange={e => store.select('vote',e.target.checked)}/>
          <span>参与匿名统计<small>提交选项和随机防重复标记。{willSave || record
            ? '答卷仍可访问时，手动删除可一并撤回这次统计。'
            : '本次统计与答卷无关联，提交后无法撤回。'}</small></span>
        </label>}
    </div>
    {error && <p role="alert" className={s.error}>{message(error)}</p>}
    <div className={s.actions}>
      <button type="button" onClick={openAgreement}>用户协议 <ChevronRight size={15}/></button>
      {(!record || (eligible && !voted)) &&
        <button className={s.primary} type="button" disabled={busy || !(willSave || willVote)} onClick={() => store.submit(answers,mode)}>
          {busy ? '处理中…' : willSave && willVote ? '保存并参与统计' : willVote ? '参与统计' : willSave ? '保存答卷' : '确认'}
        </button>}
    </div>
  </section>
}

const dateTime = value => new Date(value).toLocaleString('zh-CN', {
  year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false,
})

export function History({ onOpen }) {
  const [entries, setEntries] = useState(null)
  const [key, setKey] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [now, setNow] = useState(Date.now)
  const [refresh, setRefresh] = useState({})
  const queued = useRef(false)
  const controller = useRef(null)
  const opening = useRef(null)
  const panel = useRef(null)
  const inFlight = useRef(false)
  useBeforePaint(() => {
    const tick = setInterval(() => setNow(Date.now()), 60000)
    const sync = () => {
      if (document.hidden) return
      if (inFlight.current) { queued.current = true; return }
      setNow(Date.now())
      setRefresh({})
    }
    const unsubscribe = subscribeRecords(sync)
    document.addEventListener('visibilitychange',sync)
    return () => {
      opening.current?.abort()
      unsubscribe()
      clearInterval(tick)
      document.removeEventListener('visibilitychange',sync)
    }
  }, [])
  useEffect(() => {
    if (inFlight.current) { queued.current = true; return }
    const current = new AbortController()
    controller.current = current
    const saved = getKeys()
    const checks = saved.filter(item => !refresh.skip?.has(item.key))
    setEntries(list => {
      const previous = new Map(list?.map(item => [item.key,item]))
      return saved.map(item => {
        const before = previous.get(item.key)
        if (before && refresh.skip?.has(item.key)) return before
        return {...item,checking:true}
      })
    })
    async function check(item) {
      try {
        await metadata(item.key, current.signal)
        if (current.signal.aborted) return
        // Re-read after the request so a concurrent renewal takes precedence.
        const fresh = getKeys().find(entry => entry.key === item.key)
        setEntries(list => fresh ? list.map(entry => entry.key === item.key ? fresh : entry)
          : list.filter(entry => entry.key !== item.key))
      } catch (e) {
        if (current.signal.aborted) return
        if (e instanceof MissingRecordError) {
          setEntries(list => list.filter(entry => entry.key !== item.key))
          setNotice(previous => previous || (item.pending ? '云端未找到这份答卷。' : '已移除云端不再保留的记录。'))
        } else {
          setEntries(list => list.map(entry =>
            entry.key === item.key ? {...entry, checking:false, offline:true} : entry))
        }
      }
    }
    async function sync() {
      for (let i=0; i<checks.length && !current.signal.aborted; i+=4) {
        await Promise.all(checks.slice(i,i+4).map(check))
      }
    }
    sync()
    return () => current.abort()
  }, [refresh])
  async function access(secret, action = 'open') {
    if (inFlight.current) return
    inFlight.current = true
    controller.current?.abort()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (action === 'delete') {
        const outcome = await remove(secret)
        setEntries(list => list.filter(item => item.key !== secret))
        setNotice(deletionMessages[outcome] ?? '记录已删除。')
      } else if (action === 'renew') {
        await renew(secret)
        const record = getKeys().find(item => item.key === secret)
        if (!record) throw new MissingRecordError()
        setNow(Date.now())
        setEntries(list => list.map(item => item.key === secret ? record : item))
        setNotice({renewed:secret})
      } else {
        const request = new AbortController()
        opening.current = request
        const data = await restore(secret,request.signal)
        if (panel.current && !request.signal.aborted) onOpen(data)
      }
      if (action !== 'open') queued.current = true
    } catch (e) {
      if (!panel.current) return
      if (e instanceof MissingRecordError && action !== 'delete') {
        setEntries(list => list?.filter(item => item.key !== secret.trim().toLowerCase()))
      }
      setError(message(e))
    }
    finally {
      opening.current = null
      inFlight.current = false
      if (panel.current && queued.current) setRefresh({})
      else if (panel.current && entries?.some(item => item.checking)) {
        // Resume interrupted checks without invalidating unrelated results.
        setRefresh({skip:new Set(entries.filter(item => !item.checking).map(item => item.key))})
      }
      queued.current = false
      setConfirm('')
      setBusy(false)
    }
  }
  const renewedUntil = notice.renewed && entries?.find(item => item.key === notice.renewed)?.expires
  return <section ref={panel} className={s.panel} aria-label="管理答卷">
    <div role="status" className={s.notice}>
      {typeof notice === 'string' ? notice : renewedUntil && '已续存至 ' + dateTime(renewedUntil) + '。'}
    </div>
    {entries?.length === 0 && <p className={s.empty}>这个浏览器里没有保存的密钥。</p>}
    {entries?.map(({ key: secret, created, expires, linked, checking, offline, temporary, pending }) =>
      <div key={secret} className={s.entry}>
        <div className={s.details}>
          <button disabled={busy} className={s.open} onClick={() => access(secret)}>
            <time dateTime={created}>{dateTime(created)}</time>
            <ArrowRight size={17}/>
          </button>
          {temporary && <small className={s.temporary}>本机未能记住密钥，请在离开本页前备份。</small>}
          {(checking || offline) && Number.isFinite(Date.parse(expires)) &&
            <small>上次同步的到期时间 <time dateTime={expires}>{dateTime(expires)}</time></small>}
          {checking ? <small>{pending ? '正在确认是否保存…' : '正在核对到期时间…'}</small> : offline || pending ?
            <button className={s.retry} disabled={busy} onClick={() => setRefresh({})}>
              {pending ? '保存尚未确认，重试核对' : '未同步，重试'} <RefreshCw size={14}/>
            </button> :
            <small>云端到期 <time dateTime={expires}>{dateTime(expires)}</time><br/>
              {timeRemaining(expires,now)}{linked && ' · 已关联统计'}
            </small>}
        </div>
        {confirm === secret ? <div className={s.controls}>
          <small>永久删除本机和云端记录，并撤回关联的统计。</small>
          <button disabled={busy} onClick={() => setConfirm('')}>取消</button>
          <button disabled={busy} className={s.danger} onClick={() => access(secret,'delete')}>永久删除</button>
        </div> : <div className={s.controls}>
          {!pending && <button disabled={busy} title="从现在起再保留 30 天" onClick={() => access(secret,'renew')}>
            <RefreshCw size={15}/>续存 30 天
          </button>}
          <CopyKey secret={secret}/>
          <button disabled={busy} onClick={() => setConfirm(secret)} aria-label="删除记录"><Trash2 size={17}/></button>
        </div>}
      </div>)}
    <form className={s.import} onSubmit={e => { e.preventDefault(); access(key) }}>
      <label htmlFor="import-key"><KeyRound size={17}/>用备份密钥打开</label>
      <input id="import-key" className={s.field} type="password" autoComplete="off" placeholder="粘贴 64 位密钥"
        value={key} onChange={e => setKey(e.target.value)}/>
      <button type="submit" className={s.primary} disabled={busy || !key.trim()}>打开</button>
    </form>
    <small>续存从现在起算 30 天。拿到密钥的人都能查看、续存和删除答卷。</small>
    {error && <p role="alert" className={s.error}>{error}</p>}
  </section>
}

export function Agreement() {
  return <div className={s.agreement}>
    <h2>用户协议</h2>
    <p>这是一场关于交友偏好的实验，不能诊断心理健康。你可以跳过任何一题。请勿填写姓名、联系方式或他人的隐私。</p>
    <p><strong>只看报告，答案留在本机。</strong>「保存这份答卷」和「参与匿名统计」默认勾选，可以分别取消。点击确认后才会上传你选中的内容。</p>
    <h3>谁能查看答卷？</h3>
    <p>浏览器为每份答卷生成一把随机密钥，在本机加密后上传。服务器保存密文、访问凭证的摘要、保存和到期时间。</p>
    <p>有选项的答卷还会保存一份核对摘要，由选项和一个随机数生成。只有你同意参与统计时，浏览器才会提交这个随机数和选项，供服务器核对。</p>
    <p>密钥留在本机。换设备或清除网站数据前，请到「我的记录」复制备份。持有密钥的人都能查看、续存和删除答卷。密钥丢失后，我们无法找回。</p>
    <p>保存或续存后保留 30 天，以「我的记录」同步的云端时间为准。全站最多保留最近保存或续存的 15,000 份，超出时较早的答卷会提前清理。</p>
    <h3>统计收集什么？</h3>
    <p>浏览器提交所选选项和一个随机标记。统计表只保留汇总数字。简答文字、私人笔记和密钥不参与统计。跳过的题不计入，「记不清」只计入选项分布。报告里的勾选只改变本机的推算。</p>
    <p>服务器用标记的摘要在 30 天内防止重复计数，撤回后也一样。换浏览器可能重复参与。参与统计的答卷份数与云端保存份数、实际人数都可能不同。每项满 {threshold} 份有效回答才公布比例。</p>
    <h3>如何撤回？</h3>
    <p>在「我的记录」点「永久删除」，会删除云端答卷和本机密钥。直接清除浏览器数据只会删掉本机密钥。</p>
    <p>如果答卷标有「已关联统计」，删除时浏览器会重新提交当时的选项。服务器核对后，会一并撤回这次统计。网络中断时，请回来确认删除结果。</p>
    <p>如果只参与统计、旧版提交没有关联答卷，或答卷已到期或被提前清理，汇总数字会长期保留，无法单独撤回。</p>
    <h3>服务与隐私</h3>
    <p>网站由 Vercel 托管，数据存放在 Neon。服务运行时可能处理 IP 地址、请求时间等信息，无法保证绝对匿名。</p>
  </div>
}
