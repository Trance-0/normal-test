import { picked } from './answers.mjs'
import { archiveVersion } from './model.mjs'

const encoder = new TextEncoder()
const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,'0')).join('')
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)))
const keyring = 'normal.v1.keys'
const device = 'normal.v1.device'
const voted = 'normal.v1.voted'
const lifetime = 30 * 86400000
const validKey = key => typeof key === 'string' && /^[a-f0-9]{64}$/.test(key)
const normalize = key => key.trim().toLowerCase()
export class VaultError extends Error {}
export class MissingRecordError extends VaultError {
  constructor() { super('找不到这份答卷，密钥有误或记录已清理。') }
}
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)))
const bytes = key => new Uint8Array(key.match(/../g).map(b => parseInt(b,16)))
const aes = key => crypto.subtle.importKey('raw', bytes(key), 'AES-GCM', false, ['encrypt','decrypt'])
// Keep backup keys usable in a storage-restricted iframe until this page closes.
// These entries are never copied into another key's storage write.
const temporary = new Map()
const removed = new Set()
const recordListeners = new Set()
const pendingSaves = new WeakMap()
const sending = new Set()
const findKey = key => getKeys().find(item => item.key === key)
const missing = res => res.status === 404 && res.headers.get('X-Record-Status') === 'absent'
function onStorageChange(listener) {
  if (typeof window === 'undefined') return () => {}
  const sync = event => {
    if (event.key === keyring || event.key === voted || event.key === null) listener()
  }
  window.addEventListener?.('storage',sync)
  return () => window.removeEventListener?.('storage',sync)
}
export function subscribeStats(listener) {
  if (typeof window === 'undefined') return () => {}
  const unsubscribe = onStorageChange(listener)
  window.addEventListener?.('normal:stats',listener)
  return () => {
    unsubscribe()
    window.removeEventListener?.('normal:stats',listener)
  }
}
export function subscribeRecords(listener) {
  recordListeners.add(listener)
  const unsubscribe = onStorageChange(listener)
  return () => {
    recordListeners.delete(listener)
    unsubscribe()
  }
}
function recordsChanged() {
  for (const listener of recordListeners) listener()
}
function persistentKeys() {
  const saved = JSON.parse(localStorage.getItem(keyring) || '[]')
  // A different browser may have renewed the record since the last visit.
  return saved.filter(item => validKey(item?.key) && !removed.has(item.key))
}
const newest = (a,b) => Date.parse(b.created) - Date.parse(a.created)
export function getKeys() {
  let saved = []
  try { saved = persistentKeys().filter(item => !temporary.has(item.key)) } catch {}
  return saved.concat([...temporary.values()]).sort(newest)
}
export function timeRemaining(expires, now = Date.now()) {
  const ms = Date.parse(expires) - now
  if (!Number.isFinite(ms)) return ''
  if (ms <= 0) return '已到期，待核实'
  const minutes = Math.ceil(ms / 60000)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  const extra = (n, unit) => n ? ' ' + n + ' ' + unit : ''
  if (days) return '剩余 ' + days + ' 天' + extra(hours%24,'小时')
  if (hours) return '剩余 ' + hours + ' 小时' + extra(minutes%60,'分钟')
  return '剩余 ' + minutes + ' 分钟'
}
export function contributed() {
  try {
    const last = Number(localStorage.getItem(voted))
    if (last && Date.now() - last < lifetime) return true
    if (last) {
      localStorage.removeItem(device)
      localStorage.removeItem(voted)
    }
  } catch {}
  return false
}
// Renewal and linking only move forward. A slow GET from another window
// must never undo either change when it writes its result back.
function latest(key, {created, expires, linked}) {
  const current = findKey(key)
  if (Date.parse(current?.expires) > Date.parse(expires)) expires = current.expires
  return {created,expires,linked:current?.linked || linked}
}
function remember(key, data) {
  const entry = data.pending ? {key,created:data.created,pending:true} : {key,...latest(key,data)}
  try {
    const saved = persistentKeys().filter(item => item.key !== key)
    localStorage.setItem(keyring, JSON.stringify([...saved,entry].sort(newest)))
    temporary.delete(key)
    removed.clear()
    return true
  } catch {
    if (!data.pending) temporary.set(key,{...entry,temporary:true})
    return false
  }
}
function forgetKey(key, notify = true) {
  const known = getKeys().some(item => item.key === key)
  temporary.delete(key)
  if (!known) return
  try {
    localStorage.setItem(keyring, JSON.stringify(persistentKeys().filter(item => item.key !== key)))
    removed.clear()
  } catch { removed.add(key) }
  if (notify) recordsChanged()
}
async function authorization(key) {
  if (!validKey(key)) throw new VaultError('密钥应为 64 位数字或字母 a 至 f 的组合。')
  return 'Bearer ' + await digest('normal:access:v1:' + key)
}
function refreshStats() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('normal:stats'))
}
function assertMissing(key,wasPending) {
  // A second tab can see a pending key before the upload reaches the server.
  const current = findKey(key)
  if (sending.has(key) || (wasPending && current && !current.pending) ||
      (current?.pending && Date.now()-Date.parse(current.created)<60000)) {
    throw new VaultError('还没确认是否保存成功，请稍后重试。')
  }
  throw new MissingRecordError()
}
class AlreadySavedError extends Error {}
async function request(key, method, {body, meta, signal} = {}) {
  const wasPending = findKey(key)?.pending
  const res = await fetch(meta ? '/api/record?meta=1' : '/api/record', {
    method, headers: { Authorization:await authorization(key), 'Content-Type':'application/json' },
    body: body && JSON.stringify(body), cache:'no-store', signal,
  })
  if (missing(res)) assertMissing(key,wasPending)
  if (method === 'POST' && res.status === 409) throw new AlreadySavedError()
  if (method === 'DELETE' && res.status === 409) {
    throw new VaultError('统计信息未能核对，答卷和密钥都已保留。请重试。')
  }
  if (!res.ok) throw new VaultError('暂时无法访问记录，请稍后重试。')
  if (method === 'DELETE') {
    if (res.status !== 204) throw new VaultError('删除未确认，请重试。')
    const outcome = res.headers.get('X-Record-Deletion')
    if (!['withdrawn','deleted','absent'].includes(outcome)) throw new VaultError('删除未确认，请重试。')
    return outcome
  }
  const data = await res.json()
  if (!Number.isFinite(Date.parse(data?.created)) || !Number.isFinite(Date.parse(data?.expires)) ||
    typeof data?.linked !== 'boolean') throw new VaultError('暂时无法核对到期时间。')
  return data
}
async function syncRecord(key, method, options) {
  const previous = findKey(key)
  try {
    const data = await request(key, method, options)
    if (options?.signal?.aborted) return
    const current = findKey(key)
    if (previous && !current) throw new MissingRecordError()
    const fresh = latest(key,data)
    if (current) {
      remember(key,fresh)
      if (method === 'PATCH') recordsChanged()
    }
    return fresh
  } catch (e) {
    if (e instanceof MissingRecordError && !options?.signal?.aborted) forgetKey(key,method !== 'GET')
    throw e
  }
}
export const metadata = (key, signal) => syncRecord(normalize(key), 'GET', {meta:true,signal})
export const renew = key => syncRecord(normalize(key), 'PATCH')
export async function seal(key, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, await aes(key), encoder.encode(JSON.stringify(data)))
  const packed = new Uint8Array([...iv,...new Uint8Array(encrypted)])
  if (packed.length > 16384) throw new VaultError('记录过长，请缩短简答后再试。')
  return btoa(String.fromCharCode(...packed))
}
export async function unseal(key, payload) {
  const packed = Uint8Array.from(atob(payload), c => c.charCodeAt(0))
  const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv:packed.slice(0,12)}, await aes(key), packed.slice(12))
  return JSON.parse(new TextDecoder().decode(plain))
}
async function prepareSave(answers,mode) {
  const key = random()
  const picks = picked(answers)
  const payload = await seal(key, { answers, mode, version:archiveVersion, picks })
  const body = { payload }
  let salt
  if (Object.keys(picks).length) {
    // Keep the nonce in memory. Saving alone reveals neither it nor the picks.
    salt = random()
    body.commitment = await digest(salt + ':' + JSON.stringify(picks,Object.keys(picks).sort()))
  }
  // Persist the key before sending anything. A lost response or a tab
  // closing mid-upload must not leave an inaccessible cloud record.
  if (!remember(key,{pending:true,created:new Date().toISOString()})) {
    throw new VaultError('请允许浏览器在本机保存密钥后再试。')
  }
  const attempt = {key,picks,salt,body}
  pendingSaves.set(answers,attempt)
  recordsChanged()
  return attempt
}
function savedReceipt({key,picks,salt}, data) {
  return {key,picks,salt,...latest(key,data),remembered:!data.temporary}
}
export async function archive(answers, mode) {
  let attempt = pendingSaves.get(answers)
  if (!attempt || !findKey(attempt.key)) attempt = await prepareSave(answers,mode)
  const {key,body} = attempt
  sending.add(key)
  try {
    let result
    try {
      result = await request(key,'POST',{body})
    } catch (error) {
      // Retry sends exactly the same encrypted bytes with the original key.
      // If the first save committed, verify it before continuing to the vote.
      if (!(error instanceof AlreadySavedError)) throw error
      result = await request(key,'GET')
      if (result.payload !== body.payload) throw new VaultError('无法核对已保存的答卷。')
    }
    if (!findKey(key)) throw new MissingRecordError()
    remember(key,result)
    pendingSaves.delete(answers)
    recordsChanged()
    return savedReceipt(attempt,findKey(key))
  } catch (error) {
    if (error instanceof MissingRecordError) throw error
    throw new VaultError('保存结果还没确认。请重试，或到「我的记录」查看。')
  } finally { sending.delete(key) }
}
export async function submitReport({answers, mode, save, vote, record, onSaved}) {
  // Report the successful save before submitting a vote. A failed vote can
  // then be retried with exactly the same encrypted record and selections.
  if (save && !record) {
    record = await archive(answers,mode)
    onSaved?.(record)
  }
  if (vote) return contribute(answers,record)
}

// A round owns its consent choices and lock. Its answer revisions own their
// individual receipts, even when the panel unmounts during a network request.
const rounds = new WeakMap()
export function reportSession(session) {
  if (rounds.has(session)) return rounds.get(session)
  const receipts = new WeakMap()
  const listeners = new Set()
  let state = {save:true,vote:true,busy:false}
  function update(patch) {
    state = {...state,...patch}
    for (const listener of listeners) listener()
  }
  function receipt(answers, patch) {
    receipts.set(answers,{...receipts.get(answers),...patch})
    update()
  }
  const store = {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    snapshot: () => state,
    read: answers => receipts.get(answers) || {},
    select(name,checked) {
      if (!state.busy && (name === 'save' || name === 'vote')) update({[name]:checked})
    },
    sync(answers) {
      let {record,voted} = store.read(answers)
      const pending = pendingSaves.get(answers)
      if (!record && pending && !state.busy) {
        const confirmed = findKey(pending.key)
        if (confirmed && !confirmed.pending) {
          record = savedReceipt(pending,confirmed)
          pendingSaves.delete(answers)
          receipt(answers,{record,error:null})
        }
      }
      if (record) {
        const current = findKey(record.key)
        if (!current) {
          receipt(answers,{record:null,error:null,voted:voted ? 'previous' : undefined})
        } else {
          if (current.expires !== record.expires || current.linked !== record.linked ||
              record.remembered !== !current.temporary) {
            receipt(answers,{record:savedReceipt(record,current)})
          }
          if (current.linked && voted !== 'counted') {
            receipt(answers,{voted:'counted',error:null})
            return
          }
        }
      }
      if (!voted && contributed()) receipt(answers,{voted:'previous'})
    },
    async submit(answers,mode) {
      if (state.busy) return
      const {record,voted} = store.read(answers)
      const save = state.save && !record && Object.keys(answers).length > 0
      const vote = state.vote && !voted && Object.keys(picked(answers)).length > 0
      if (!save && !vote) return
      update({busy:true})
      receipt(answers,{error:null})
      try {
        const result = await submitReport({
          answers,mode,save,vote,record,
          onSaved: saved => receipt(answers,{record:saved}),
        })
        if (result) {
          const gone = (record || save) && !store.read(answers).record
          receipt(answers,{voted:gone ? 'previous' : result.counted ? 'counted' : 'duplicate'})
        }
      } catch (error) {
        receipt(answers,error instanceof MissingRecordError ? {record:null,error} : {error})
      } finally {
        update({busy:false})
      }
    },
  }
  rounds.set(session,store)
  return store
}

export async function contribute(answers, record) {
  const key = record?.key
  const picks = record?.picks ?? picked(answers)
  if (!Object.keys(picks).length) throw new VaultError('没有可统计的选项。')
  if (contributed()) return {counted:false}
  let browser
  try {
    browser = localStorage.getItem(device)
    if (!validKey(browser)) browser = random()
    localStorage.setItem(device, browser)
  } catch { throw new VaultError('请允许浏览器保存防重复标记后再试。') }
  const headers = {'Content-Type':'application/json'}
  const body = {browser,picks}
  if (record != null) {
    if (!validKey(record.salt)) throw new VaultError('缺少核对凭证，未计入统计。')
    headers.Authorization = await authorization(key)
    body.salt = record.salt
  }
  const res = await fetch('/api/contribute', {method:'POST',headers,
    body: JSON.stringify(body)})
  if (key && missing(res)) {
    forgetKey(key)
    throw new MissingRecordError()
  }
  if (key && res.status === 409) throw new VaultError('选项与保存的答卷不一致，未计入统计。')
  if (!res.ok) throw new VaultError('暂时无法提交统计，请稍后重试。')
  const result = await res.json()
  if (typeof result.counted !== 'boolean') throw new VaultError('提交未确认，请重试。')
  if (key && result.counted) {
    const entry = getKeys().find(item => item.key === key)
    if (entry) {
      remember(key,{...entry, linked:true})
      recordsChanged()
    }
  }
  try { localStorage.setItem(voted,String(Date.now())) } catch {}
  if (result.counted) refreshStats()
  return result
}
export async function restore(key, signal) {
  key = normalize(key)
  const previous = findKey(key)
  let record
  try { record = await request(key,'GET',{signal}) }
  catch (e) {
    signal?.throwIfAborted()
    if (e instanceof MissingRecordError) forgetKey(key)
    throw e
  }
  signal?.throwIfAborted()
  const { answers, mode, version } = await unseal(key, record.payload)
  signal?.throwIfAborted()
  if (previous && !findKey(key)) throw new MissingRecordError()
  remember(key,record)
  return {answers, mode, version}
}
export async function remove(key) {
  key = normalize(key)
  let body
  try {
    const {payload, linked} = await request(key,'GET')
    // Never send selections for a save-only or pre-linking record.
    if (linked) {
      let picks
      try { ({picks} = await unseal(key,payload)) }
      catch { throw new VaultError('无法解密这份答卷，已保留答卷和密钥。') }
      if (!picks) throw new VaultError('无法核对关联统计，已保留答卷和密钥。')
      body = {picks}
    }
  } catch (e) {
    if (!(e instanceof MissingRecordError)) throw e
  }
  // A retry after a lost response is safe. Only the DELETE acknowledgement
  // confirms completion, even when the preceding GET no longer finds a row.
  const outcome = await request(key,'DELETE',{body})
  forgetKey(key)
  refreshStats()
  return outcome
}
