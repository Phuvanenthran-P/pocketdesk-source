import { useContext } from 'react'
import { HostSettingsContext } from './host-settings-context'

export function useHostSettings() {
  const context = useContext(HostSettingsContext)
  if (!context) throw new Error('useHostSettings must be used inside HostSettingsProvider.')
  return context
}
