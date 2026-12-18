export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
]

export function parseIceTransportPolicy(value: unknown): RTCIceTransportPolicy | null {
  return value === 'all' || value === 'relay' ? value : null
}

export type IceCandidateSummary = {
  candidateType: string
  protocol: string
}

export type IceCandidatePairSummary = {
  state: string
  nominated: boolean
  selected: boolean
  localCandidateType: string
  remoteCandidateType: string
  protocol: string
  bytesSent: number
  bytesReceived: number
  currentRoundTripTime?: number
}

function isIceServerUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^(stun|stuns|turn|turns):[^\s,]+$/i.test(value)
  )
}

export function parseIceServers(value: unknown): RTCIceServer[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 8) {
    return null
  }

  const iceServers: RTCIceServer[] = []

  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return null
    }

    const candidate = entry as Record<string, unknown>
    const urls = typeof candidate.urls === 'string'
      ? [candidate.urls]
      : candidate.urls

    if (
      !Array.isArray(urls) ||
      urls.length === 0 ||
      urls.length > 8 ||
      !urls.every(isIceServerUrl)
    ) {
      return null
    }

    const usesTurn = urls.some((url) => /^(turn|turns):/i.test(url))
    const username = candidate.username
    const credential = candidate.credential
    const credentialType = candidate.credentialType

    if (usesTurn && (
      typeof username !== 'string' ||
      username.length === 0 ||
      typeof credential !== 'string' ||
      credential.length === 0
    )) {
      return null
    }

    if (
      (username !== undefined && typeof username !== 'string') ||
      (credential !== undefined && typeof credential !== 'string') ||
      (credentialType !== undefined && credentialType !== 'password')
    ) {
      return null
    }

    iceServers.push({
      urls: candidate.urls as string | string[],
      ...(typeof username === 'string' ? { username } : {}),
      ...(typeof credential === 'string' ? { credential } : {}),
      ...(credentialType === 'password' ? { credentialType: 'password' as const } : {}),
    })
  }

  return iceServers
}

export function summarizeIceCandidate(
  candidate: RTCIceCandidate | RTCIceCandidateInit
): IceCandidateSummary {
  const parts = typeof candidate.candidate === 'string'
    ? candidate.candidate.trim().split(/\s+/)
    : []
  const typeIndex = parts.indexOf('typ')

  return {
    candidateType: typeIndex >= 0 ? (parts[typeIndex + 1] || 'unknown') : 'unknown',
    protocol: parts[2]?.toLowerCase() || 'unknown',
  }
}

export async function collectIceCandidatePairStats(
  peerConnection: RTCPeerConnection
): Promise<IceCandidatePairSummary[]> {
  const stats = await peerConnection.getStats()
  const statsById = stats as unknown as Map<string, RTCStats>
  const summaries: IceCandidatePairSummary[] = []

  stats.forEach((report) => {
    if (report.type !== 'candidate-pair') return

    const pair = report as RTCIceCandidatePairStats & {
      selected?: boolean
      protocol?: string
    }
    const selected = pair.selected === true

    if (pair.state !== 'succeeded' && !pair.nominated && !selected) {
      return
    }

    const localCandidate = pair.localCandidateId
      ? statsById.get(pair.localCandidateId) as (RTCStats & {
          candidateType?: string
          protocol?: string
        }) | undefined
      : undefined
    const remoteCandidate = pair.remoteCandidateId
      ? statsById.get(pair.remoteCandidateId) as (RTCStats & {
          candidateType?: string
          protocol?: string
        }) | undefined
      : undefined

    summaries.push({
      state: pair.state,
      nominated: pair.nominated === true,
      selected,
      localCandidateType: localCandidate?.candidateType || 'unknown',
      remoteCandidateType: remoteCandidate?.candidateType || 'unknown',
      protocol: localCandidate?.protocol || remoteCandidate?.protocol || pair.protocol || 'unknown',
      bytesSent: pair.bytesSent || 0,
      bytesReceived: pair.bytesReceived || 0,
      ...(typeof pair.currentRoundTripTime === 'number'
        ? { currentRoundTripTime: pair.currentRoundTripTime }
        : {}),
    })
  })

  return summaries
}
