import { useContext } from 'react'
import { HostSessionContext } from './host-session-context'

export function useHostSession() {
  const context = useContext(HostSessionContext)
  if (!context) throw new Error('useHostSession must be used inside HostSessionProvider.')
  return context
}
