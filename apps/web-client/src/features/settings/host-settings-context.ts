import { createContext } from 'react'

export type StreamQuality = '720p' | '1080p'

export type HostSettings = {
  streamQuality: StreamQuality
  includeSystemAudio: boolean
}

export type HostSettingsContextValue = {
  settings: HostSettings
  updateSettings: (patch: Partial<HostSettings>) => void
}

export const DEFAULT_HOST_SETTINGS: HostSettings = {
  streamQuality: '720p',
  includeSystemAudio: false,
}

export const HostSettingsContext = createContext<HostSettingsContextValue | null>(null)
