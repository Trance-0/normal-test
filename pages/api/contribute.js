import { submitVote, validVote } from '../../server/db.mjs'

export const config = { api: { bodyParser: { sizeLimit: '2kb' } } }

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).end()
  }
  if (req.headers['sec-fetch-site'] === 'cross-site') return res.status(403).end()
  const type = req.headers['content-type']?.split(';')[0].trim().toLowerCase()
  if (type !== 'application/json') return res.status(415).end()
  if (!validVote(req.body)) return res.status(400).end()
  try {
    return res.json(await submitVote(req.body))
  } catch {
    return res.status(503).end()
  }
}
