import { classify } from './experiment.mjs'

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
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)))
const bytes = key => new Uint8Array(key.match(/../g).map(b => parseInt(b,16)))
const aes = key => crypto.subtle.importKey('raw', bytes(key), 'AES-GCM', false, ['encrypt','decrypt'])
export function getKeys() {
  try {
    const saved = JSON.parse(localStorage.getItem(keyring) || '[]')
    const kept = saved.filter(item => validKey(item?.key) && Date.now() - Date.parse(item.created) < lifetime)
    if (saved.length !== kept.length) localStorage.setItem(keyring,JSON.stringify(kept))
    return kept
  } catch { return [] }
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
function remember(key, created) {
  try {
    const saved = getKeys().filter(item => item.key !== key)
    localStorage.setItem(keyring, JSON.stringify([{key,created}, ...saved]))
    return true
  } catch { return false }
}
function forgetKey(key) {
  try { localStorage.setItem(keyring, JSON.stringify(getKeys().filter(item => item.key !== key))) } catch {}
}
async function request(key, method, body) {
  if (!validKey(key)) throw new VaultError('密钥应为 64 位数字或字母 a 至 f 的组合。')
  const token = await digest('normal:access:v1:' + key)
  const res = await fetch('/api/record', {
    method, headers: { Authorization:'Bearer ' + token, 'Content-Type':'application/json' },
    body: body && JSON.stringify(body), cache:'no-store',
  })
  if (res.status === 404) {
    forgetKey(key)
    if (method === 'DELETE') return null
    throw new VaultError('密钥有误或记录已清理。')
  }
  if (!res.ok) throw new VaultError('暂时无法访问记录，请稍后重试。')
  return method === 'DELETE' ? null : res.json()
}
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
export async function archive(answers, mode) {
  const key = random()
  const payload = await seal(key, { answers, mode, version:1 })
  try {
    const test = keyring + '.test'
    localStorage.setItem(test, '1')
    localStorage.removeItem(test)
  } catch { throw new VaultError('请允许浏览器在本机保存密钥后再试。') }
  const result = await request(key, 'POST', {payload})
  return { ...result, key, remembered:remember(key,result.created) }
}
export async function contribute(answers) {
  const flags = classify(answers)
  if (!Object.values(flags).some(v => v !== null)) throw new VaultError('没有可统计的答案。')
  if (contributed()) return {counted:false}
  let browser
  try {
    browser = localStorage.getItem(device)
    if (!validKey(browser)) browser = random()
    localStorage.setItem(device, browser)
  } catch { throw new VaultError('请允许浏览器保存防重复标记后再试。') }
  const res = await fetch('/api/contribute', {method:'POST',headers:{'Content-Type':'application/json'},
    body: JSON.stringify({browser,answers:flags})})
  if (!res.ok) throw new VaultError('暂时无法提交统计，请稍后重试。')
  const result = await res.json()
  try { localStorage.setItem(voted,String(Date.now())) } catch {}
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('normal:stats'))
  return result
}
export async function restore(key) {
  key = normalize(key)
  const {payload,created} = await request(key,'GET')
  const data = await unseal(key, payload)
  remember(key,created)
  return data
}
export async function remove(key) {
  key = normalize(key)
  await request(key,'DELETE')
  forgetKey(key)
}
