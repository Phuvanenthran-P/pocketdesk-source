import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { emptyHostSessionSnapshot, HostSessionContext } from './host-session-context'

export function HostSessionProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState(emptyHostSessionSnapshot)
  const revokeActionRef = useRef<(() => boolean) | null>(null)
  const publishSnapshot = useCallback((next: Omit<typeof snapshot, 'lastUpdatedAt'>) => {
    setSnapshot({ ...next, lastUpdatedAt: Date.now() })
  }, [])
  const refreshSnapshot = useCallback(() => {
    setSnapshot((current) => ({ ...current, lastUpdatedAt: Date.now() }))
  }, [])


  const registerRevokeViewer = useCallback((action: (() => boolean) | null) => {
    revokeActionRef.current = action
  }, [])
  const revokeViewer = useCallback(() => revokeActionRef.current?.() ?? false, [])

  const value = useMemo(() => ({ snapshot, publishSnapshot, refreshSnapshot, registerRevokeViewer, revokeViewer }), [snapshot, publishSnapshot, refreshSnapshot, registerRevokeViewer, revokeViewer])
  return <HostSessionContext.Provider value={value}>{children}</HostSessionContext.Provider>
}
