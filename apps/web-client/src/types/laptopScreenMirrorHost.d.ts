import type { ViewerInputMessage } from '../services/remote-input/protocol.mjs'

export type RemoteInputSessionState = {
  authorized: boolean
  connected: boolean
  capturing: boolean
  streaming: boolean
}

declare global {
  interface Window {
    laptopMirror?: {
      android: {
        status(): Promise<{ available?: boolean; error?: string; scrcpyAvailable?: boolean; scrcpyRunning?: boolean; devices: { serial: string; state: string }[] }>
        start(serial: string): Promise<void>
        stop(): Promise<void>
      }
      capture: {
        list(): Promise<CaptureSource[]>
        select(id: string): Promise<void>
      }
    }
  }

  interface Window {
    laptopScreenMirrorHost?: {
      getRuntimeVersion(): string
      updateRemoteInputSession(session: RemoteInputSessionState): Promise<boolean>
      setRemoteControlEnabled(enabled: boolean): Promise<{ ok: boolean; error?: string }>
      probeRemoteInput(): Promise<{ ok: boolean; error?: string; elevated?: boolean }>
      sendRemoteInput(message: string | ViewerInputMessage): Promise<{ ok: boolean; textFieldFocused?: boolean }>
    }
  }
}

export type CaptureSource = { id: string; name: string; thumbnail?: string }

export {}
