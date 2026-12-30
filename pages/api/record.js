import { forget, readRecord, saveRecord } from '../../server/db.mjs'

export const config = { api: { bodyParser: { sizeLimit:'26kb' } } }
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (!['GET','POST','DELETE'].includes(req.method)) return res.status(405).end()
  const match = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')
  if (!match) return res.status(401).end()
  if (req.headers['sec-fetch-site'] === 'cross-site') return res.status(403).end()
  const token = match[1]
  try {
    if (req.method === 'GET') {
      const record = await readRecord(token)
      return record ? res.json(record) : res.status(404).end()
    }
    if (req.method === 'DELETE') { await forget(token); return res.status(204).end() }
    const {payload} = req.body || {}
    if (typeof payload !== 'string') return res.status(400).end()
    const data = Buffer.from(payload,'base64')
    if (data.length < 29 || data.length > 16384 || data.toString('base64') !== payload) return res.status(400).end()
    const result = await saveRecord(token,data)
    return res.status(result.duplicate ? 409 : 201).json(result)
  } catch { return res.status(503).end() }
}
