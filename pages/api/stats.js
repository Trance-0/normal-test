import { statistics } from '../../server/db.mjs'

export default async function handler(req,res) {
  if(req.method !== 'GET') return res.status(405).end()
  try {
    const result = await statistics()
    res.setHeader('Cache-Control','public, s-maxage=300, stale-while-revalidate=60')
    res.json(result)
  } catch { res.status(503).end() }
}
