import { useEffect, useState } from 'react'
import { subscribeStats } from './vault.mjs'

// One request for all questions. Selecting an answer never triggers a write.
export default function useStatistics(active = true) {
  const [stats, setStats] = useState(null)
  const [version, refresh] = useState(0)
  useEffect(() => {
    if (!active) { setStats(null); return }
    const controller = new AbortController()
    const update = () => refresh(n => n+1)
    const whenVisible = () => { if (!document.hidden) update() }
    const unsubscribe = subscribeStats(update)
    document.addEventListener('visibilitychange', whenVisible)
    fetch('/api/stats', {cache:'no-store', signal:controller.signal})
      .then(response => {
        if (!response.ok) throw new Error()
        return response.json()
      })
      .then(result => { if (!controller.signal.aborted) setStats(result) })
      .catch(() => { if (!controller.signal.aborted) setStats(false) })
    return () => {
      controller.abort()
      unsubscribe()
      document.removeEventListener('visibilitychange', whenVisible)
    }
  }, [active,version])
  return [stats, () => refresh(n => n+1)]
}
