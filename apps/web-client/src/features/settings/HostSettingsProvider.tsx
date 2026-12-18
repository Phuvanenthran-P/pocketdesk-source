import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { DEFAULT_HOST_SETTINGS, HostSettingsContext, type HostSettings } from './host-settings-context'

const storageKey = 'laptop-screen-mirror-host-settings-v2'

function readSettings(): HostSettings {
  try {
    const saved = localStorage.getItem(storageKey)
    if (!saved) return DEFAULT_HOST_SETTINGS
    const value: unknown = JSON.parse(saved)
    if (value === null || typeof value !== 'object') return DEFAULT_HOST_SETTINGS
    const candidate = value as Partial<HostSettings>
    return {
      streamQuality: candidate.streamQuality === '1080p' ? '1080p' : '720p',
      includeSystemAudio: typeof candidate.includeSystemAudio === 'boolean'
        ? candidate.includeSystemAudio
        : DEFAULT_HOST_SETTINGS.includeSystemAudio,
    }
  } catch {
    return DEFAULT_HOST_SETTINGS
  }
}

export function HostSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<HostSettings>(readSettings)
  const updateSettings = useCallback((patch: Partial<HostSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch }
      try {
        localStorage.setItem(storageKey, JSON.stringify(next))
      } catch (error) {
        console.warn('Unable to persist Host settings:', error)
      }
      return next
    })
  }, [])
  const value = useMemo(() => ({ settings, updateSettings }), [settings, updateSettings])
  return <HostSettingsContext.Provider value={value}>{children}</HostSettingsContext.Provider>
}
