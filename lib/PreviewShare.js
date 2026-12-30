import { useEffect, useState } from 'react'
import { Check, Share2 } from 'lucide-react'
import s from './normal.module.css'
import w from './writing.module.css'

export default function PreviewShare({ path }) {
  const [copied,setCopied] = useState('')
  useEffect(()=>{
    if (!copied) return
    const timer = setTimeout(()=>setCopied(''),2400)
    return ()=>clearTimeout(timer)
  },[copied])
  async function copy() {
    const url = window.location.origin + path
    try {
      await navigator.clipboard.writeText(url)
      setCopied(path)
    } catch { window.prompt('请手动复制链接',url) }
  }
  const done = copied === path
  return <>
    <button type="button" className={w.share} aria-label="复制当前页链接" title="复制当前页链接" onClick={copy}>
      {done ? <Check size={17}/> : <Share2 size={17}/>}
    </button>
    {done && <div role="status" className={s.toast}>链接已复制</div>}
  </>
}
