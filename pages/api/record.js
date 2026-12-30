import { BallotConflict, forget, readRecord, renewRecord, saveRecord } from '../../server/db.mjs'

export const config = { api: { bodyParser: { sizeLimit:'26kb' } } }

function sendRecord(res, record) {
  if (record) return res.json(record)
  res.setHeader('X-Record-Status', 'absent')
  return res.status(404).end()
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (!['GET','POST','PATCH','DELETE'].includes(req.method)) {
    res.setHeader('Allow','GET, POST, PATCH, DELETE')
    return res.status(405).end()
  }
  const match = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')
  if (!match) return res.status(401).end()
  if (req.headers['sec-fetch-site'] === 'cross-site') return res.status(403).end()
  const token = match[1]
  try {
    if (req.method === 'GET') {
      const record = await readRecord(token, req.query?.meta === '1')
      return sendRecord(res,record)
    }
    const body = req.body == null || req.body === '' ? {} : req.body
    if (typeof body !== 'object' || Array.isArray(body)) return res.status(400).end()
    if (req.method === 'PATCH') {
      if (Object.keys(body).length) return res.status(400).end()
      const record = await renewRecord(token)
      return sendRecord(res,record)
    }
    if (req.method === 'DELETE') {
      if (Object.keys(body).some(key=>key!=='picks')) return res.status(400).end()
      const outcome = await forget(token,body.picks)
      res.setHeader('X-Record-Deletion', outcome)
      return res.status(204).end()
    }
    const {payload,commitment} = body
    if (typeof payload !== 'string' || Object.keys(body).some(key=>!['payload','commitment'].includes(key)) ||
        (commitment !== undefined && (typeof commitment !== 'string' || !/^[a-f0-9]{64}$/.test(commitment)))) {
      return res.status(400).end()
    }
    const data = Buffer.from(payload,'base64')
    if (data.length < 29 || data.length > 16384 || data.toString('base64') !== payload) return res.status(400).end()
    const result = await saveRecord(token,data,commitment)
    return res.status(result.duplicate ? 409 : 201).json(result)
  } catch (error) { return res.status(error instanceof BallotConflict ? 409 : 503).end() }
}
