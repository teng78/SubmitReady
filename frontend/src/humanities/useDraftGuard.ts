import { useEffect } from 'react'

// This workspace intentionally keeps manuscripts out of local storage.
export function useDraftGuard(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const leave = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true }
    const navigate = (event: MouseEvent) => {
      if (event.button || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('.cs-header a[href]')
      if (!link || link.target || link.pathname === '/humanities') return
      if (!window.confirm('离开文科报告会清除当前文稿和手动修改。请先复制或下载需要保留的内容。确定离开吗？'))
        event.preventDefault()
    }
    window.addEventListener('beforeunload', leave)
    document.addEventListener('click', navigate, true)
    return () => {
      window.removeEventListener('beforeunload', leave)
      document.removeEventListener('click', navigate, true)
    }
  }, [enabled])
}
