import { statistics } from '../../server/db.mjs'

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store')
  if(req.method !== 'GET') return res.status(405).end()
  try {
    const result = await statistics()
    res.json(result)
  } catch {
    res.status(503).end()
  }
}
