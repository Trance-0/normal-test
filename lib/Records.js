import { useEffect, useState } from 'react'
import { ArrowRight, Check, ChevronRight, Copy, KeyRound, Trash2 } from 'lucide-react'
import { archive, contribute, contributed, getKeys, remove, restore, VaultError } from './vault.mjs'
import { classify, threshold } from './experiment.mjs'
import s from './records.module.css'

const message = e => e instanceof VaultError ? e.message : '操作未确认，请检查网络后重试。'

function CopyKey({ secret }) {
  const [state, setState] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(secret)
      setState('copied')
    } catch { setState('select') }
  }
  if (state === 'select') return <input className={s.field} aria-label="请手动复制密钥" readOnly
    value={secret} onFocus={e => e.target.select()} autoFocus/>
  return <button type="button" onClick={copy} aria-live="polite">
    {state ? <><Check size={16}/>已复制</> : <><Copy size={16}/>复制密钥</>}
  </button>
}

export function SavePanel({ answers, mode, openAgreement }) {
  const [save, setSave] = useState(false)
  const [vote, setVote] = useState(false)
  const [record, setRecord] = useState(null)
  const [voted, setVoted] = useState('')
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState([])
  const eligible = Object.values(classify(answers)).some(bit => bit !== null)
  const hasAnswer = Object.keys(answers).length > 0
  useEffect(() => {
    if (contributed()) setVoted('此浏览器近 30 天已参与统计')
  }, [])
  async function submit() {
    setBusy(true)
    setErrors([])
    const pending = []
    if (save && !record && hasAnswer) pending.push(archive(answers, mode).then(result => {
      setRecord(result)
      setSave(false)
    }))
    if (vote && !voted && eligible) pending.push(contribute(answers).then(result => {
      setVoted(result.counted ? '已计入匿名统计' : '此浏览器近 30 天已参与统计')
      setVote(false)
    }))
    const results = await Promise.allSettled(pending)
    setErrors(results.filter(r => r.status === 'rejected').map(r => message(r.reason)))
    setBusy(false)
  }
  if (!hasAnswer) return null
  return <section className={s.panel} aria-label="保存与统计">
    <div aria-live="polite">
      {record ? <div className={s.success}>
        <Check size={18}/>{record.remembered ? '已存入「我的记录」' : '已加密保存，本机未能记住密钥，请立即备份'}
        <CopyKey secret={record.key}/>
      </div> : <label className={s.option}>
        <input type="checkbox" disabled={busy} checked={save} onChange={e => setSave(e.target.checked)}/>
        <span>保存这份答卷<small>整份答卷在本机加密后上传，最多保留 30 天。密钥留在本机。</small></span>
      </label>}
      {voted ? <div className={s.success}><Check size={18}/>{voted}</div> :
        eligible && <label className={s.option}>
          <input type="checkbox" disabled={busy} checked={vote} onChange={e => setVote(e.target.checked)}/>
          <span>参与匿名统计<small>提交每项是否符合和随机防重复标记。简答原文不参与统计，汇总后无法撤回。</small></span>
        </label>}
    </div>
    {errors.length > 0 && <p role="alert" className={s.error}>{[...new Set(errors)].join(' ')}</p>}
    <div className={s.actions}>
      <button type="button" onClick={openAgreement}>用户协议 <ChevronRight size={15}/></button>
      {(!record || (eligible && !voted)) &&
        <button className={s.primary} type="button" disabled={busy || !(save || vote)} onClick={submit}>
          {busy ? '处理中…' : save && vote ? '保存并参与统计' : vote ? '参与统计' : save ? '保存答卷' : '确认'}
        </button>}
    </div>
  </section>
}

export function History({ onOpen }) {
  const [entries, setEntries] = useState(null)
  const [key, setKey] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setEntries(getKeys()) }, [])
  async function access(secret, deleting = false) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (deleting) await remove(secret)
      else onOpen(await restore(secret))
    } catch (e) { setError(message(e)) }
    finally {
      setEntries(getKeys())
      setConfirm('')
      setBusy(false)
    }
  }
  return <section className={s.panel} aria-label="管理答卷">
    {entries?.length === 0 && <p className={s.empty}>这个浏览器还没有保存过密钥。</p>}
    {entries?.map(({ key: secret, created }) => <div key={secret} className={s.entry}>
      <button disabled={busy} className={s.open} onClick={() => access(secret)}>
        <time dateTime={created}>{new Date(created).toLocaleString('zh-CN', {hour12:false})}</time>
        <ArrowRight size={17}/>
      </button>
      {confirm === secret ? <>
        <button disabled={busy} onClick={() => setConfirm('')}>取消</button>
        <button disabled={busy} className={s.danger} onClick={() => access(secret, true)}>永久删除</button>
      </> : <>
        <CopyKey secret={secret}/>
        <button disabled={busy} onClick={() => setConfirm(secret)} aria-label="删除记录"><Trash2 size={17}/></button>
      </>}
    </div>)}
    <form className={s.import} onSubmit={e => { e.preventDefault(); access(key) }}>
      <label htmlFor="import-key"><KeyRound size={17}/>用备份密钥打开</label>
      <input id="import-key" className={s.field} type="password" autoComplete="off" placeholder="粘贴 64 位密钥"
        value={key} onChange={e => setKey(e.target.value)}/>
      <button type="submit" className={s.primary} disabled={busy || !key.trim()}>打开</button>
    </form>
    <small>任何持有密钥的人都能查看和删除答卷。请妥善保管。</small>
    {error && <p role="alert" className={s.error}>{error}</p>}
  </section>
}

export function Agreement() {
  return <div className={s.agreement}>
    <h2>用户协议</h2>
    <p>这是一场关于交友偏好的实验，不能诊断心理健康。你可以跳过任何题目。请别填写实名、联系方式或他人的隐私。</p>
    <p><strong>默认只在本机作答。</strong>看报告无需上传答案。下面两项都由你选择，勾选并确认后才会提交。</p>
    <h3>保存答卷</h3>
    <p>浏览器给每份答卷生成一把随机密钥，把选项、简答和私人笔记一起加密。服务器保存密文、访问凭证的摘要和保存时间。</p>
    <p>密钥留在浏览器里。清除网站数据或换设备前，请在「我的记录」里复制备份。任何拿到密钥的人都能打开或删除这份答卷，遗失后我们无法找回。</p>
    <p>答卷最多保留 30 天。全站最多保留最近 15,000 份，超出时先清理最早的。你也可以在「我的记录」里提前删除。</p>
    <h3>参与匿名统计</h3>
    <p>浏览器提交每项结果（符合、不符合或未知）和一个随机标记。统计不收简答原文、私人笔记或答卷密钥。未知项不计入该项比例。</p>
    <p>服务器用标记的摘要在 30 天内防止重复计数。换浏览器或清除数据可能重复参与，所以我们统计的是答卷数。每项满 {threshold} 份有效回答才公布比例。</p>
    <p>统计只长期保留汇总数字，无法单独撤回。删除个人答卷也不会改变这些数字。</p>
    <h3>服务与隐私</h3>
    <p>网站由 Vercel 托管，数据存放在 Neon。运行和维护服务时可能处理 IP 地址、请求时间等信息，无法保证绝对匿名。</p>
  </div>
}
