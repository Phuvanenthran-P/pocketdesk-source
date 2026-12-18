import { createContext } from 'react'

export type HostSessionSnapshot = {
  sessionActive: boolean
  viewerAuthorized: boolean
  viewerConnected: boolean
  streaming: boolean
  remoteControlEnabled: boolean
  pairingServiceConnected: boolean
  approvalPending: boolean
  revokingViewer: boolean
  lastUpdatedAt: number
}

export type HostSessionContextValue = {
  snapshot: HostSessionSnapshot
  publishSnapshot: (snapshot: Omit<HostSessionSnapshot, 'lastUpdatedAt'>) => void
  refreshSnapshot: () => void
  registerRevokeViewer: (action: (() => boolean) | null) => void
  revokeViewer: () => boolean
}

export const emptyHostSessionSnapshot: HostSessionSnapshot = {
  sessionActive: false,
  viewerAuthorized: false,
  viewerConnected: false,
  streaming: false,
  remoteControlEnabled: false,
  pairingServiceConnected: false,
  approvalPending: false,
  revokingViewer: false,
  lastUpdatedAt: Date.now(),
}

export const HostSessionContext = createContext<HostSessionContextValue | null>(null)
