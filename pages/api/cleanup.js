import { cleanup } from '../../server/db.mjs'

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store')
  const secret = process.env.CRON_SECRET
  if (req.method !== 'GET' || !secret || req.headers.authorization !== 'Bearer ' + secret) return res.status(401).end()
  try { await cleanup(); res.status(204).end() }
  catch { res.status(503).end() }
}
