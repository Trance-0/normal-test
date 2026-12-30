import { BallotConflict, submitVote, validVote } from '../../server/db.mjs'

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
  const auth = req.headers.authorization
  const token = /^Bearer ([a-f0-9]{64})$/.exec(auth)?.[1]
  if (auth !== undefined && !token) return res.status(401).end()
  if (!validVote(req.body,Boolean(token))) return res.status(400).end()
  try {
    const result = await submitVote(req.body,token)
    if (!result.missing) return res.json(result)
    res.setHeader('X-Record-Status', 'absent')
    return res.status(404).end()
  } catch (error) {
    return res.status(error instanceof BallotConflict ? 409 : 503).end()
  }
}
