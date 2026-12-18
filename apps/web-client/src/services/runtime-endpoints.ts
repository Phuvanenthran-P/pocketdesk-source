export const backendOrigin = window.location.protocol === 'file:'
  ? 'http://127.0.0.1:8787'
  : ''

const configuredSignalingUrl = import.meta.env.VITE_SIGNALING_URL?.trim()
const configuredViewerUrl = import.meta.env.VITE_VIEWER_URL?.trim()

export function backendUrl(path: string): string {
  return `${backendOrigin}${path}`
}

export function backendWebSocketUrl(path: string): string {
  // The installed Electron host uses a file:// origin and must connect to the
  // configured Render signaling server. A hosted browser viewer should use its
  // own origin so a stale build-time URL cannot send it to another service.
  if (window.location.protocol === 'file:') {
    if (configuredSignalingUrl) {
      const endpoint = new URL(path, configuredSignalingUrl)
      endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:'
      return endpoint.toString()
    }
    return `ws://127.0.0.1:8787${path}`
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${window.location.host}${path}`
}

export function publicViewerUrl(): string | null {
  if (!configuredViewerUrl) return null
  try {
    const url = new URL(configuredViewerUrl)
    return ['https:', 'http:'].includes(url.protocol) ? url.toString() : null
  } catch {
    return null
  }
}
