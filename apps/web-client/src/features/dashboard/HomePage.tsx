import { useCallback, useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  DEFAULT_ICE_SERVERS,
  parseIceServers,
  parseIceTransportPolicy,
  summarizeIceCandidate,
  collectIceCandidatePairStats,
} from '../../services/webrtc/ice'
import {
  createHostControlState,
  parseViewerInputMessage,
} from '../../services/remote-input/protocol.mjs'
import { useHostSession } from '../devices/useHostSession'
import { useHostSettings } from '../settings/useHostSettings'
import { backendUrl, backendWebSocketUrl, publicViewerUrl } from '../../services/runtime-endpoints'

import {
  Monitor,
  Wifi,
  Smartphone,
  QrCode,
  ShieldCheck,
  ArrowRight,
  Play,
  Square,
  Video,
  CircleCheck,
  Circle,
} from 'lucide-react'

type NetworkStatus = {
  status: 'ready' | 'pending' | 'error'
  publicBaseUrl?: string | null
  stableBaseUrl?: string | null
  accessUrls?: string[]
  transport?: {
    localProtocol: 'http:' | 'https:'
    networkProtocol: 'http:' | 'https:'
    tlsRequired: boolean
  }
  network?: {
    adapter: string
    ssid: string
    ipAddress: string
    subnet: string
  }
  trusted?: boolean
  mobileAccessEnabled?: boolean
  message?: string
}

type PairingStatus =
  | 'idle'
  | 'connecting'
  | 'waiting'
  | 'connected'
  | 'error'

type StreamStatus =
  | 'idle'
  | 'capturing'
  | 'connecting'
  | 'streaming'
  | 'error'

type HostSession = {
  code: string
  hostToken: string
}

type ViewerApprovalRequest = {
  requestId: string
  expiresAt: number
}

type HostSignalMessage = {
  type: string
  code?: string
  hostToken?: string
  pairingCredential?: string
  pairingCredentialExpiresAt?: number
  viewerConnected?: boolean
  viewerAuthorized?: boolean
  revoked?: boolean
  requestId?: string | null
  expiresAt?: number
  approved?: boolean
  payload?: RTCSessionDescriptionInit | RTCIceCandidateInit | null
  iceServers?: unknown
  iceTransportPolicy?: unknown
  message?: string
  errorCode?: string
}

function readStoredHostSession(): HostSession | null {
  try {
    const code = sessionStorage.getItem('laptop-screen-mirror-host-code')
    const hostToken = sessionStorage.getItem('laptop-screen-mirror-host-token')

    if (code && /^\d{6}$/.test(code) && hostToken) {
      return { code, hostToken }
    }
  } catch (error) {
    console.error('Unable to read stored host session:', error)
  }

  return null
}

function HomePage() {
  const { publishSnapshot, registerRevokeViewer } = useHostSession()
  const { settings } = useHostSettings()
  // Network state
  const [networkStatus, setNetworkStatus] = useState<NetworkStatus>({
    status: 'pending',
    message: 'Checking network...',
  })

  // WebSocket and WebRTC references
  const socketRef = useRef<WebSocket | null>(null)
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null)
  const screenStreamRef = useRef<MediaStream | null>(null)
  const previewRef = useRef<HTMLVideoElement | null>(null)

  const viewerConnectedRef = useRef(false)
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([])
  const iceServersRef = useRef<RTCIceServer[]>(
    DEFAULT_ICE_SERVERS.map((server) => ({ ...server }))
  )
  const iceTransportPolicyRef = useRef<RTCIceTransportPolicy>('all')
  const creatingOfferRef = useRef(false)
  const negotiationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const controlChannelRef = useRef<RTCDataChannel | null>(null)
  const remoteControlEnabledRef = useRef(false)
  const viewerAuthorizedRef = useRef(false)
  const remoteInputSessionRef = useRef({
    authorized: false,
    connected: false,
    capturing: false,
    streaming: false,
  })

  // Restore persisted host session during initial state creation, not in an effect.
  const [initialHostSession] = useState<HostSession | null>(readStoredHostSession)

  // Host session recovery
  const hostSessionRef = useRef<HostSession | null>(initialHostSession)
  const connectHostRef = useRef<((isReconnect?: boolean) => void) | null>(null)
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reconnectAttemptsRef = useRef(0)
  const shouldReconnectRef = useRef(false)
  const resumePendingRef = useRef(false)

  // Pairing state
  const [pairingCode, setPairingCode] = useState(initialHostSession?.code ?? '')
  const [pairingCredential, setPairingCredential] = useState('')
  const [pairingStatus, setPairingStatus] =
    useState<PairingStatus>('idle')

  const [pairingMessage, setPairingMessage] = useState(
    'Generate a temporary code to connect your mobile device.'
  )

  // Screen-sharing state
  const [streamStatus, setStreamStatus] =
    useState<StreamStatus>('idle')

  const [streamMessage, setStreamMessage] = useState(
    'Generate a pairing code before starting screen sharing.'
  )

  const [viewerConnected, setViewerConnected] = useState(false)
  const [nativeHostAvailable, setNativeHostAvailable] = useState(false)
  const [remoteControlEnabled, setRemoteControlEnabledState] = useState(false)
  const [controlChannelReady, setControlChannelReady] = useState(false)
  const [viewerAuthorized, setViewerAuthorized] = useState(false)
  const [revokingViewer, setRevokingViewer] = useState(false)
  const [viewerApprovalRequest, setViewerApprovalRequest] =
    useState<ViewerApprovalRequest | null>(null)
  const [approvalAction, setApprovalAction] = useState<
    'approve' | 'reject' | null
  >(null)

  const [webrtcDiagnostics, setWebrtcDiagnostics] = useState(
    'WebRTC diagnostics: Not started'
  )

  useEffect(() => {
    publishSnapshot({
      sessionActive: Boolean(pairingCode),
      viewerAuthorized,
      viewerConnected,
      streaming: streamStatus === 'streaming',
      remoteControlEnabled,
      pairingServiceConnected: pairingStatus === 'waiting' || pairingStatus === 'connected',
      approvalPending: Boolean(viewerApprovalRequest),
      revokingViewer,
    })
  }, [publishSnapshot, pairingCode, viewerAuthorized, viewerConnected, streamStatus, remoteControlEnabled, pairingStatus, viewerApprovalRequest, revokingViewer])

  const disableRemoteControl = useCallback(() => {
    const channel = controlChannelRef.current
    if (channel?.readyState === 'open') {
      const state = createHostControlState(false)
      if (state) channel.send(state)
    }
    remoteControlEnabledRef.current = false
    setRemoteControlEnabledState(false)
    void window.laptopScreenMirrorHost?.setRemoteControlEnabled(false)
  }, [])

  const updateNativeRemoteInputSession = useCallback((patch: Partial<typeof remoteInputSessionRef.current>) => {
    const next = { ...remoteInputSessionRef.current, ...patch }
    remoteInputSessionRef.current = next
    const bridge = window.laptopScreenMirrorHost
    if (bridge) void bridge.updateRemoteInputSession(next)
      .then((accepted) => {
        if (!accepted) disableRemoteControl()
      })
      .catch((error) => console.warn('[HOST] Native input session update failed:', error))

    if (!next.authorized || !next.connected || !next.capturing || !next.streaming) {
      disableRemoteControl()
    }
  }, [disableRemoteControl])

  const enableRemoteControl = async () => {
    const session = remoteInputSessionRef.current
    if (!nativeHostAvailable) {
      setPairingMessage('Remote control is available only in the installed PocketDesk Windows app.')
      return
    }

    if (!session.authorized || !viewerAuthorized) {
      setPairingMessage('Approve the phone connection on this computer before enabling remote control.')
      return
    }
    if (!session.connected || !viewerConnected) {
      setPairingMessage('Connect the approved phone before enabling remote control.')
      return
    }
    if (!session.capturing || !session.streaming || streamStatus !== 'streaming') {
      setPairingMessage('Start screen sharing and wait until the phone displays the live screen.')
      return
    }
    // Queue the control state until the WebRTC data channel opens.

    try {
      const result = await window.laptopScreenMirrorHost?.setRemoteControlEnabled(true)
      if (!result?.ok) {
        setPairingMessage(result?.error || 'Windows did not enable remote input. Restart PocketDesk and try again.')
        return
      }

      const probe = await window.laptopScreenMirrorHost?.probeRemoteInput()
      if (!probe?.ok) {
        await window.laptopScreenMirrorHost?.setRemoteControlEnabled(false)
        setPairingMessage(probe?.error || 'Windows did not accept remote input. Restart PocketDesk and try again.')
        return
      }

      remoteControlEnabledRef.current = true
      setRemoteControlEnabledState(true)
      const channel = controlChannelRef.current
      if (channel?.readyState === 'open') channel.send(createHostControlState(true)!)
      setPairingMessage(channel?.readyState === 'open'
        ? probe.elevated
          ? 'Remote control is enabled for the approved phone. PocketDesk is running with administrator permission.'
          : 'Remote control is enabled for the approved phone.'
        : 'Remote control is enabled on the laptop; waiting for the phone control channel.')
    } catch (error) {
      console.error('[HOST] Unable to enable native remote input:', error)
      setPairingMessage(error instanceof Error
        ? `Windows could not enable remote input: ${error.message}`
        : 'Windows could not enable remote input. Restart PocketDesk and try again.')
    }
  }

  const toggleRemoteControl = () => {
    if (remoteControlEnabledRef.current) {
      disableRemoteControl()
    } else {
      void enableRemoteControl()
    }
  }


  useEffect(() => {
    let active = true
    const bridge = window.laptopScreenMirrorHost
    if (!bridge) return

    Promise.resolve(bridge.getRuntimeVersion())
      .then((version) => {
        if (active && version) setNativeHostAvailable(true)
      })
      .catch((error) => console.warn('[HOST] Native Host bridge unavailable:', error))

    return () => {
      active = false
      disableRemoteControl()
      updateNativeRemoteInputSession({
        authorized: false,
        connected: false,
        capturing: false,
        streaming: false,
      })
    }
  }, [disableRemoteControl, updateNativeRemoteInputSession])

  // QR URL
  const pairingCredentialValue =
    pairingCode && pairingCredential
      ? `${pairingCode}.${pairingCredential}`
      : ''

  const qrValue = (() => {
    if (
      !pairingCredentialValue ||
      !publicViewerUrl()
    ) {
      return ''
    }

    try {
      const url = new URL(publicViewerUrl()!)
      // Vite is built with relative asset paths, so keep the trailing slash.
      // Without it, /react-viewer resolves ./assets from the site root.
      url.pathname = '/react-viewer/'
      url.searchParams.set('code', pairingCode)
      url.hash = new URLSearchParams({ credential: pairingCredential }).toString()
      return url.toString()
    } catch (error) {
      console.error('Unable to build the mobile pairing URL:', error)
      return ''
    }
  })()

  // Fetch network status
  useEffect(() => {
    let active = true

    const fetchNetworkStatus = async () => {
      try {
        const response = await fetch(backendUrl('/api/network'), {
          cache: 'no-store',
        })

        if (!response.ok) {
          throw new Error('Network API request failed')
        }

        const data: NetworkStatus = await response.json()

        if (active) {
          setNetworkStatus(data)
        }
      } catch {
        if (active) {
          setNetworkStatus({
            status: 'error',
            message: 'Unable to retrieve network status.',
          })
        }
      }
    }

    fetchNetworkStatus()
    const refreshTimer = window.setInterval(fetchNetworkStatus, 10_000)

    return () => {
      active = false
      window.clearInterval(refreshTimer)
    }
  }, [])

  // Send messages using the existing server protocol.
  const sendSignal = (type: string, payload: unknown = null) => {
    const socket = socketRef.current

    if (socket?.readyState !== WebSocket.OPEN) {
      return false
    }

    socket.send(JSON.stringify({ type, payload }))
    return true
  }

  const decideViewerAccess = (approved: boolean) => {
    const request = viewerApprovalRequest
    const socket = socketRef.current

    if (!request || socket?.readyState !== WebSocket.OPEN) {
      setPairingMessage(
        'The pairing service is not connected. Reconnect before deciding access.'
      )
      return
    }

    const action = approved ? 'approve' : 'reject'
    setApprovalAction(action)

    socket.send(JSON.stringify({
      type: approved ? 'approve-viewer' : 'reject-viewer',
      requestId: request.requestId,
    }))
  }

  const revokeViewerAccess = useCallback(() => {
    const socket = socketRef.current

    if (!viewerAuthorized || revokingViewer) return false

    if (socket?.readyState !== WebSocket.OPEN) {
      setPairingMessage(
        'The pairing service is disconnected. Reconnect before revoking viewer access.'
      )
      return false
    }

    setRevokingViewer(true)
    socket.send(JSON.stringify({ type: 'revoke-viewer' }))
    return true
  }, [viewerAuthorized, revokingViewer])

  useEffect(() => {
    registerRevokeViewer(revokeViewerAccess)
    return () => registerRevokeViewer(null)
  }, [registerRevokeViewer, revokeViewerAccess])

  // Close the current WebRTC connection.
  const closePeerConnection = useCallback(() => {
    if (negotiationTimeoutRef.current) {
      clearTimeout(negotiationTimeoutRef.current)
      negotiationTimeoutRef.current = null
    }
    const pc = peerConnectionRef.current

    disableRemoteControl()
    controlChannelRef.current = null
    setControlChannelReady(false)
    updateNativeRemoteInputSession({ streaming: false })

    if (pc) {
      pc.onicecandidate = null
      pc.onconnectionstatechange = null
      pc.oniceconnectionstatechange = null
      pc.onicegatheringstatechange = null
      pc.onsignalingstatechange = null
      pc.onicecandidateerror = null
      pc.ondatachannel = null

      pc.close()
      peerConnectionRef.current = null
    }

    pendingCandidatesRef.current = []
    creatingOfferRef.current = false
  }, [disableRemoteControl, updateNativeRemoteInputSession])

  // Create a WebRTC connection.
  const createPeerConnection = () => {
    closePeerConnection()

    const stream = screenStreamRef.current

    if (!stream) {
      throw new Error('Screen capture is not active.')
    }

    const pc = new RTCPeerConnection({
      iceServers: iceServersRef.current,
      iceTransportPolicy: iceTransportPolicyRef.current,
    })

    peerConnectionRef.current = pc

    const attachControlChannel = (channel: RTCDataChannel) => {
      if (channel.label !== 'laptopscreenmirror-control-v1') {
        channel.close()
        return
      }
      controlChannelRef.current?.close()
      controlChannelRef.current = channel
      const sendControlState = () => {
        const state = createHostControlState(remoteControlEnabledRef.current)
        if (state && channel.readyState === 'open') channel.send(state)
      }
      channel.onopen = () => {
        setControlChannelReady(true)
        sendControlState()
      }
      channel.onclose = () => {
        if (controlChannelRef.current !== channel) return
        controlChannelRef.current = null
        setControlChannelReady(false)
        disableRemoteControl()
      }
      channel.onerror = () => disableRemoteControl()
      channel.onmessage = (messageEvent) => {
        if (messageEvent.data === 'control-state-request') {
          sendControlState()
          return
        }
        if (!remoteControlEnabledRef.current || !viewerAuthorizedRef.current || !viewerConnectedRef.current) return
        const input = parseViewerInputMessage(messageEvent.data)
        if (input) {
          void window.laptopScreenMirrorHost?.sendRemoteInput(JSON.stringify(input)).then((result) => {
            if (input.type !== 'pointer-button' || input.pressed || !result?.ok) return
            if (controlChannelRef.current !== channel || channel.readyState !== 'open') return
            const focusState = createHostControlState(remoteControlEnabledRef.current, Boolean(result.textFieldFocused))
            if (focusState) channel.send(focusState)
          }).catch((error) => {
            console.error('[HOST] Native remote input failed:', error)
            remoteControlEnabledRef.current = false
            setRemoteControlEnabledState(false)
            setPairingMessage(error instanceof Error
              ? `Remote input failed: ${error.message}`
              : 'Remote input failed. Restart PocketDesk and try again.')
            disableRemoteControl()
          })
        }
      }
      if (channel.readyState === 'open') {
        setControlChannelReady(true)
        sendControlState()
      }
    }

    // The offerer must create the data channel before createOffer() so its
    // SDP includes the SCTP application section. The viewer can then receive
    // this channel after applying the offer and answer with it negotiated.
    pc.ondatachannel = (event) => attachControlChannel(event.channel)
    attachControlChannel(pc.createDataChannel('laptopscreenmirror-control-v1', { ordered: true }))

    pc.oniceconnectionstatechange = () => {
      if (peerConnectionRef.current !== pc) return

      const info = `ICE: ${pc.iceConnectionState} | Connection: ${pc.connectionState}`

      console.log('[HOST]', info)
      setWebrtcDiagnostics(info)

      void collectIceCandidatePairStats(pc)
        .then((pairs) => {
          if (peerConnectionRef.current !== pc) return
          console.info('[HOST] ICE candidate-pair stats:', pairs.length ? pairs : 'No candidate pair selected yet.')
        })
        .catch((error) => {
          console.warn('[HOST] Unable to collect ICE candidate-pair stats:', error)
        })
    }

    pc.onicegatheringstatechange = () => {
      console.log('[HOST] ICE gathering:', pc.iceGatheringState)
    }

    pc.onsignalingstatechange = () => {
      console.log('[HOST] Signaling:', pc.signalingState)
    }

    pc.onicecandidateerror = (event) => {
      console.error('[HOST] ICE candidate error:', {
        code: event.errorCode,
        message: event.errorText,
        url: event.url,
      })
    }

    stream.getTracks().forEach((track) => {
      pc.addTrack(track, stream)
    })

    pc.onicecandidate = (event) => {
      if (peerConnectionRef.current !== pc) return

      if (event.candidate) {
        console.log('[HOST] ICE candidate:', summarizeIceCandidate(event.candidate))
        sendSignal('ice-candidate', event.candidate.toJSON())
      }
    }

    pc.onconnectionstatechange = () => {
      if (peerConnectionRef.current !== pc) return

      const streaming = pc.connectionState === 'connected'
      updateNativeRemoteInputSession({ streaming })
      if (!streaming) disableRemoteControl()

      switch (pc.connectionState) {
        case 'connected':
          setStreamStatus('streaming')
          setStreamMessage('Your laptop screen is being shared.')
          break

        case 'connecting':
          setStreamStatus('connecting')
          setStreamMessage('Establishing video connection...')
          break

        case 'disconnected':
          setStreamStatus('connecting')
          setStreamMessage('Video connection interrupted.')
          break

        case 'failed':
          setStreamStatus('error')
          setStreamMessage(
            'Video connection failed. Try stopping and restarting screen sharing.'
          )
          break

        case 'closed':
          break
      }
    }

    return pc
  }

  // Create and send a WebRTC offer.
  const createOffer = async () => {
    if (
      !viewerConnectedRef.current ||
      !screenStreamRef.current ||
      creatingOfferRef.current ||
      socketRef.current?.readyState !== WebSocket.OPEN
    ) {
      return
    }

    // Do not try to share an ended screen-capture track.
    const videoTrack = screenStreamRef.current.getVideoTracks()[0]

    if (!videoTrack || videoTrack.readyState === 'ended') {
      setStreamStatus('error')
      setStreamMessage(
        'Screen capture has ended. Select your screen again to resume sharing.'
      )
      return
    }

    creatingOfferRef.current = true

    try {
      const pc = createPeerConnection()

      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)

      if (peerConnectionRef.current !== pc) return

      if (!sendSignal('offer', pc.localDescription)) {
        throw new Error('Unable to send WebRTC offer.')
      }

      setStreamStatus('connecting')
      setStreamMessage('Offer sent. Waiting for mobile video connection...')
      if (negotiationTimeoutRef.current) clearTimeout(negotiationTimeoutRef.current)
      negotiationTimeoutRef.current = setTimeout(() => {
        negotiationTimeoutRef.current = null
        if (peerConnectionRef.current !== pc || pc.connectionState === 'connected') return
        setStreamStatus('error')
        setStreamMessage('Mobile video negotiation timed out. Check TURN/ICE reachability and try again.')
      }, 15_000)
    } catch (error) {
      console.error('WebRTC offer error:', error)

      setStreamStatus('error')
      setStreamMessage(
        error instanceof Error
          ? error.message
          : 'Unable to create WebRTC offer.'
      )
    } finally {
      creatingOfferRef.current = false
    }
  }

  // Process incoming signaling messages.
  const handleSignal = async (data: HostSignalMessage) => {
    switch (data.type) {
      case 'ice-server-config': {
        const iceServers = parseIceServers(data.iceServers)
        const iceTransportPolicy = parseIceTransportPolicy(data.iceTransportPolicy)

        if (!iceServers || !iceTransportPolicy) {
          console.error('[HOST] Ignoring invalid ICE server configuration from the signaling server.')
          break
        }

        iceServersRef.current = iceServers
        iceTransportPolicyRef.current = iceTransportPolicy
        console.info(`[HOST] ICE configuration received (${iceServers.length} server entries, policy: ${iceTransportPolicy}).`)
        break
      }

      case 'host-registered': {
        viewerAuthorizedRef.current = false
        updateNativeRemoteInputSession({ authorized: false, connected: false })
        setViewerAuthorized(false)
        setViewerConnected(false)
        setRevokingViewer(false)

        if (!data.code || !data.hostToken || !data.pairingCredential) {
          setPairingStatus('error')
          setPairingMessage(
            'Server did not provide the host recovery or one-time pairing credentials.'
          )
          return
        }

        const session: HostSession = {
          code: data.code,
          hostToken: data.hostToken,
        }

        hostSessionRef.current = session
        resumePendingRef.current = false

        try {
          sessionStorage.setItem(
            'laptop-screen-mirror-host-code',
            session.code
          )

          sessionStorage.setItem(
            'laptop-screen-mirror-host-token',
            session.hostToken
          )
        } catch (error) {
          console.error(
            'Unable to store host recovery session:',
            error
          )
        }

        reconnectAttemptsRef.current = 0

        setPairingCode(data.code)
        setPairingCredential(data.pairingCredential)
        setPairingStatus('waiting')

        setPairingMessage(
          'Share the QR code or the full one-time credential. It expires in 5 minutes and is consumed after approval.'
        )

        break
      }

      case 'host-resumed': {
        resumePendingRef.current = false
        reconnectAttemptsRef.current = 0

        if (data.code) {
          setPairingCode(data.code)
        }

        setPairingCredential(data.pairingCredential || '')
        setViewerAuthorized(Boolean(data.viewerAuthorized))
        viewerAuthorizedRef.current = Boolean(data.viewerAuthorized)
        updateNativeRemoteInputSession({
          authorized: Boolean(data.viewerAuthorized),
          connected: Boolean(data.viewerConnected),
        })
        setViewerConnected(Boolean(data.viewerConnected))
        viewerConnectedRef.current = Boolean(data.viewerConnected)
        setRevokingViewer(false)

        setPairingStatus(
          data.viewerConnected ? 'connected' : 'waiting'
        )

        setPairingMessage(
          data.viewerConnected
            ? 'Host recovered. Reconnecting screen stream...'
            : data.pairingCredential
              ? 'Host recovered. A fresh one-time pairing credential is ready.'
              : 'Host connection recovered. Generate a new one-time pairing credential when needed.'
        )

        if (data.viewerConnected && screenStreamRef.current) {
          closePeerConnection()
          await createOffer()
        }

        break
      }

      case 'host-unavailable': {
        resumePendingRef.current = false
        hostSessionRef.current = null
        try {
          sessionStorage.removeItem('laptop-screen-mirror-host-code')
          sessionStorage.removeItem('laptop-screen-mirror-host-token')
        } catch (error) {
          console.error('Unable to clear the stale host recovery session:', error)
        }
        setPairingCode('')
        setPairingCredential('')
        setPairingStatus('connecting')
        setPairingMessage('The previous server session expired. Generating a fresh pairing code…')
        if (socketRef.current?.readyState === WebSocket.OPEN) {
          socketRef.current.send(JSON.stringify({ type: 'register-host' }))
        }
        break
      }

      case 'pairing-credential-issued': {
        if (!data.pairingCredential) {
          setPairingMessage('The server did not return a new pairing credential.')
          break
        }

        setPairingCredential(data.pairingCredential)
        setPairingMessage('A new one-time pairing credential is ready. It expires in 5 minutes.')
        break
      }

      case 'viewer-approval-request': {
        if (!data.requestId || !data.expiresAt) {
          console.error('[HOST] Received an invalid viewer approval request.')
          break
        }

        setViewerApprovalRequest({
          requestId: data.requestId,
          expiresAt: data.expiresAt,
        })
        setApprovalAction(null)
        setPairingMessage(
          'A device with the one-time pairing credential is requesting access. Review the request on this computer.'
        )
        break
      }

      case 'viewer-approval-result': {
        // The server has exactly one pending request per room. Clear it on
        // the authoritative decision response (do not rely on a stale closure).
        setViewerApprovalRequest(null)
        setApprovalAction(null)

        if (data.approved === false) {
          setPairingMessage(
            data.message || 'The connection request was not approved.'
          )
        } else if (data.approved === true) {
          setPairingMessage('Device approved. Establishing the connection...')
        }
        break
      }

      case 'viewer-approval-expired': {
        setViewerApprovalRequest(null)
        setApprovalAction(null)
        setPairingMessage(
          'The connection request expired before it was reviewed.'
        )
        break
      }

      case 'viewer-approval-cancelled': {
        setViewerApprovalRequest(null)
        setApprovalAction(null)
        setPairingMessage('The pending connection request was cancelled.')
        break
      }

      case 'viewer-connected':
      case 'viewer-joined': {
        setViewerApprovalRequest(null)
        setApprovalAction(null)
        viewerConnectedRef.current = true
        updateNativeRemoteInputSession({ connected: true })
        setViewerConnected(true)
        setViewerAuthorized(true)
        viewerAuthorizedRef.current = true
        updateNativeRemoteInputSession({ authorized: true, connected: true })
        setPairingCredential('')
        setRevokingViewer(false)
        setPairingStatus('connected')

        setPairingMessage('Phone connected successfully.')

        if (screenStreamRef.current) {
          await createOffer()
        }

        break
      }

      case 'answer': {
        const pc = peerConnectionRef.current

        if (!pc || !data.payload) return

        console.log('[HOST] Received WebRTC answer')

        await pc.setRemoteDescription(
          data.payload as RTCSessionDescriptionInit
        )

        console.log('[HOST] Remote description set successfully')

        const candidates = [...pendingCandidatesRef.current]
        pendingCandidatesRef.current = []

        console.log(
          '[HOST] Processing queued ICE candidates:',
          candidates.length
        )

        for (const candidate of candidates) {
          try {
            await pc.addIceCandidate(candidate)

            console.log(
              '[HOST] Queued ICE candidate added successfully:',
              summarizeIceCandidate(candidate)
            )
          } catch (error) {
            console.error(
              '[HOST] Failed to add queued ICE candidate:',
              error
            )
          }
        }

        break
      }

      case 'ice-candidate': {
        const pc = peerConnectionRef.current

        if (!pc || !data.payload) {
          console.warn(
            '[HOST] ICE candidate ignored: no peer connection or payload'
          )
          return
        }

        const candidate = data.payload as RTCIceCandidateInit

        console.log(
          '[HOST] Received remote ICE candidate:',
          summarizeIceCandidate(candidate)
        )

        if (pc.remoteDescription) {
          await pc.addIceCandidate(candidate)
          console.log('[HOST] Remote ICE candidate added successfully')
        } else {
          pendingCandidatesRef.current.push(candidate)
          console.log('[HOST] Remote ICE candidate queued')
        }

        break
      }

      case 'viewer-disconnected': {
        setViewerApprovalRequest(null)
        setApprovalAction(null)
        viewerConnectedRef.current = false
        updateNativeRemoteInputSession({ connected: false })
        updateNativeRemoteInputSession({ connected: false })
        setViewerConnected(false)
        setPairingStatus('waiting')

        closePeerConnection()

        setPairingMessage(
          'Phone disconnected. Waiting for reconnection.'
        )

        if (screenStreamRef.current) {
          setStreamStatus('capturing')
          setStreamMessage(
            'Screen capture is active. Waiting for your phone to reconnect.'
          )
        }

        break
      }

      case 'viewer-revocation-result': {
        setRevokingViewer(false)

        if (data.revoked !== true) {
          setPairingMessage(
            data.message || 'Unable to revoke viewer access.'
          )
          break
        }

        viewerConnectedRef.current = false
        viewerAuthorizedRef.current = false
        updateNativeRemoteInputSession({ authorized: false, connected: false })
        setViewerConnected(false)
        setViewerAuthorized(false)
        setViewerApprovalRequest(null)
        setApprovalAction(null)
        setPairingStatus('waiting')
        setPairingCredential(data.pairingCredential || '')
        closePeerConnection()

        setPairingMessage(
          data.pairingCredential
            ? 'Viewer access revoked. A fresh one-time credential is ready for a newly approved connection.'
            : 'Viewer access revoked. Generate a new one-time credential before pairing another device.'
        )

        if (screenStreamRef.current) {
          setStreamStatus('capturing')
          setStreamMessage(
            'Screen capture remains active on this computer. No mobile viewer currently has access.'
          )
        }

        break
      }

      case 'room-expired': {
        viewerAuthorizedRef.current = false
        updateNativeRemoteInputSession({ authorized: false, connected: false })
        setViewerAuthorized(false)
        setRevokingViewer(false)
        setViewerApprovalRequest(null)
        setApprovalAction(null)
        viewerConnectedRef.current = false
        setViewerConnected(false)

        hostSessionRef.current = null
        resumePendingRef.current = false

        try {
          sessionStorage.removeItem(
            'laptop-screen-mirror-host-code'
          )

          sessionStorage.removeItem(
            'laptop-screen-mirror-host-token'
          )
        } catch (error) {
          console.error('Unable to clear expired session:', error)
        }

        setPairingCode('')
        setPairingCredential('')
        setPairingStatus('idle')

        setPairingMessage(
          'Pairing session expired. Generate a new code.'
        )

        stopSharing()

        break
      }

      case 'host-disconnected': {
        setViewerApprovalRequest(null)
        setApprovalAction(null)
        viewerConnectedRef.current = false
        updateNativeRemoteInputSession({ connected: false, streaming: false })
        viewerAuthorizedRef.current = false
        updateNativeRemoteInputSession({ authorized: false, connected: false })
        setViewerConnected(false)

        closePeerConnection()

        setPairingStatus('error')
        setPairingMessage('Host disconnected.')

        break
      }

      case 'error': {
        console.error('[HOST] Server error:', data.message)

        // A rate limit is temporary, not proof that the recovery token is stale.
        // Preserve the token so the host can retry after the indicated delay.
        if (resumePendingRef.current) {
          resumePendingRef.current = false
          shouldReconnectRef.current = false

          const wasRateLimited = data.errorCode === 'PAIRING_RATE_LIMITED'

          if (!wasRateLimited) {
            hostSessionRef.current = null

            try {
              sessionStorage.removeItem(
                'laptop-screen-mirror-host-code'
              )

              sessionStorage.removeItem(
                'laptop-screen-mirror-host-token'
              )
            } catch (error) {
              console.error(
                'Unable to clear rejected recovery session:',
                error
              )
            }
          }

          const socket = socketRef.current

          if (socket) {
            socket.onclose = null
            socket.close()
            socketRef.current = null
          }

          if (!wasRateLimited) {
            setPairingCode('')
            setPairingCredential('')
            setPairingMessage(
              'Previous session could not be recovered. Generate a new pairing code.'
            )
          } else {
            setPairingMessage(
              data.message || 'Session recovery is temporarily rate limited. Try again later.'
            )
          }

          setPairingStatus('error')
          break
        }

        setPairingStatus('error')
        setPairingMessage(data.message || 'Pairing failed.')

        break
      }
    }
  }

  // Connect or reconnect the laptop host.
  const connectHost = (isReconnect = false) => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }

    const existingSocket = socketRef.current

    if (
      existingSocket?.readyState === WebSocket.OPEN ||
      existingSocket?.readyState === WebSocket.CONNECTING
    ) {
      return
    }

    // Remove handlers from an old closing socket.
    if (existingSocket) {
      existingSocket.onopen = null
      existingSocket.onmessage = null
      existingSocket.onerror = null
      existingSocket.onclose = null
      existingSocket.close()

      socketRef.current = null
    }

    setPairingStatus('connecting')

    setPairingMessage(
      isReconnect
        ? 'Reconnecting to pairing service...'
        : 'Connecting to pairing service...'
    )

    const socket = new WebSocket(backendWebSocketUrl('/ws'))

    socketRef.current = socket

    socket.onopen = () => {
      const session = hostSessionRef.current

      if (session) {
        resumePendingRef.current = true

        setPairingMessage(
          'Recovering your previous pairing session...'
        )

        socket.send(
          JSON.stringify({
            type: 'resume-host',
            code: session.code,
            hostToken: session.hostToken,
          })
        )
      } else {
        resumePendingRef.current = false

        setPairingMessage('Generating pairing code...')

        socket.send(
          JSON.stringify({
            type: 'register-host',
          })
        )
      }
    }

    socket.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data)

        await handleSignal(data)
      } catch (error) {
        console.error('Signaling error:', error)

        setStreamStatus('error')
        setStreamMessage(
          'An error occurred while processing signaling.'
        )
      }
    }

    socket.onerror = () => {
      setPairingMessage(
        'Connection problem. Attempting recovery...'
      )
    }

    socket.onclose = () => {
      if (socketRef.current === socket) {
        socketRef.current = null
      }

      viewerConnectedRef.current = false
      setViewerConnected(false)
      setViewerApprovalRequest(null)
      setApprovalAction(null)

      closePeerConnection()

      if (
        shouldReconnectRef.current &&
        hostSessionRef.current
      ) {
        setPairingStatus('connecting')

        setPairingMessage(
          'Connection lost. Reconnecting automatically...'
        )

        const delay = Math.min(
          1000 * Math.pow(2, reconnectAttemptsRef.current),
          15000
        )

        reconnectAttemptsRef.current += 1

        reconnectTimerRef.current = setTimeout(() => {
          reconnectTimerRef.current = null
          connectHost(true)
        }, delay)

        return
      }

      setPairingStatus('error')
      setPairingMessage(
        'Connection to pairing service was lost.'
      )
    }
  }

  // Refresh the callback ref after every committed render. connectHost intentionally
  // closes over the current signaling handlers, so its identity changes per render.
  // This effect performs no state updates; it only publishes the latest callback.
  useEffect(() => {
    connectHostRef.current = connectHost
  })

  const generateNewPairingCredential = () => {
    if (socketRef.current?.readyState !== WebSocket.OPEN) {
      setPairingMessage('Reconnect to the pairing service before generating a new credential.')
      return
    }

    if (viewerAuthorized || viewerApprovalRequest) {
      setPairingMessage('Revoke the approved viewer and finish pending requests before rotating the credential.')
      return
    }

    setPairingCredential('')
    setPairingMessage('Generating a new one-time pairing credential...')
    sendSignal('rotate-pairing-credential')
  }

  const copyPairingCredential = async () => {
    if (!pairingCredentialValue) return

    try {
      await navigator.clipboard.writeText(pairingCredentialValue)
      setPairingMessage('Full one-time pairing credential copied.')
    } catch (error) {
      console.error('Unable to copy pairing credential:', error)
      setPairingMessage('Copy was unavailable. Select and copy the displayed credential manually.')
    }
  }

  // Generate a new code or recover an existing session.
  const generateConnectionCode = () => {
    if (!networkStatus.mobileAccessEnabled) {
      setPairingStatus('error')
      setPairingMessage('Mobile access is not enabled.')
      return
    }

    if (
      pairingStatus === 'waiting' ||
      pairingStatus === 'connected'
    ) {
      return
    }

    // Restore credentials if this page was refreshed.
    if (!hostSessionRef.current) {
      try {
        const code = sessionStorage.getItem(
          'laptop-screen-mirror-host-code'
        )

        const hostToken = sessionStorage.getItem(
          'laptop-screen-mirror-host-token'
        )

        if (code && hostToken) {
          hostSessionRef.current = {
            code,
            hostToken,
          }

          setPairingCode(code)
        }
      } catch (error) {
        console.error(
          'Unable to read recovery session:',
          error
        )
      }
    }

    shouldReconnectRef.current = true
    reconnectAttemptsRef.current = 0

    connectHost(false)
  }

  // Start Windows screen capture.
  const startSharing = async () => {
    if (!pairingCode) {
      setStreamStatus('error')
      setStreamMessage('Generate a pairing code first.')
      return
    }

    if (!viewerAuthorized) {
      setStreamMessage('Approve a mobile viewer before starting screen sharing.')
      return
    }

    if (socketRef.current?.readyState !== WebSocket.OPEN) {
      setStreamStatus('error')
      setStreamMessage('Pairing server is not connected.')
      return
    }

    if (screenStreamRef.current) return

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setStreamStatus('error')
      setStreamMessage(
        'Screen capture is unavailable in this browser context.'
      )
      return
    }

    try {
      const captureOptions = {
        video: {
          width: { max: settings.streamQuality === '1080p' ? 1920 : 1280 },
          height: { max: settings.streamQuality === '1080p' ? 1080 : 720 },
          frameRate: { max: settings.streamQuality === '1080p' ? 30 : 20 },
        },
        audio: settings.includeSystemAudio,
        ...(settings.includeSystemAudio ? { systemAudio: 'include' as const } : {}),
      } as MediaStreamConstraints & {
        systemAudio?: 'include'
      }

      const stream =
        await navigator.mediaDevices.getDisplayMedia(captureOptions)

      const videoTrack = stream.getVideoTracks()[0]
      const captureIsPrimary = videoTrack?.getSettings().displaySurface === 'monitor'
      if (!window.laptopScreenMirrorHost || !captureIsPrimary) {
        stream.getTracks().forEach((track) => track.stop())
        throw new Error('Remote control requires the Electron primary-display capture path.')
      }

      const audioTracks = stream.getAudioTracks()

      console.log(
        '[HOST] System audio tracks captured:',
        audioTracks.length
      )

      screenStreamRef.current = stream
      updateNativeRemoteInputSession({ capturing: true })

      if (previewRef.current) {
        previewRef.current.srcObject = stream
      }

      if (videoTrack) {
        videoTrack.onended = () => {
          stopSharing()
        }
      }

      setStreamStatus('capturing')

      setStreamMessage(
        viewerConnectedRef.current
          ? 'Screen captured. Connecting to your phone...'
          : 'Screen capture active. Waiting for your phone.'
      )

      if (viewerConnectedRef.current) {
        await createOffer()
      }
    } catch (error) {
      console.error('Screen capture error:', error)

      screenStreamRef.current = null

      setStreamStatus('error')

      setStreamMessage(
        error instanceof Error
          ? `Screen capture cancelled or failed: ${error.message}`
          : 'Unable to start screen capture.'
      )
    }
  }

  // Stop screen sharing.
  function stopSharing() {
    disableRemoteControl()
    updateNativeRemoteInputSession({ capturing: false, streaming: false })
    if (viewerConnectedRef.current) {
      sendSignal('stop-sharing', null)
    }

    const stream = screenStreamRef.current

    if (stream) {
      stream.getTracks().forEach((track) => {
        track.onended = null
        track.stop()
      })

      screenStreamRef.current = null
    }

    closePeerConnection()

    if (previewRef.current) {
      previewRef.current.srcObject = null
    }

    setStreamStatus('idle')
    setStreamMessage('Screen sharing stopped.')
  }

  // Restore the host session after a page refresh.
  // Also clean up connections when the component unmounts.
  useEffect(() => {
    if (hostSessionRef.current) {
      shouldReconnectRef.current = true
      connectHostRef.current?.(true)
    }

    return () => {
      shouldReconnectRef.current = false
      resumePendingRef.current = false

      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current)
        reconnectTimerRef.current = null
      }

      const socket = socketRef.current

      socketRef.current = null

      if (socket) {
        socket.onopen = null
        socket.onmessage = null
        socket.onerror = null
        socket.onclose = null

        socket.close()
      }

      const stream = screenStreamRef.current

      if (stream) {
        stream.getTracks().forEach((track) => {
          track.onended = null
          track.stop()
        })

        screenStreamRef.current = null
      }

      closePeerConnection()
    }
  }, [closePeerConnection])

  const pairingReady = pairingStatus === 'waiting' || pairingStatus === 'connected'
  const streamReady = streamStatus === 'streaming'
  const setupSteps = [
    {
      title: 'Pairing service',
      done: pairingReady,
      description: pairingReady ? 'Host session is ready.' : 'Connect the Host to the pairing service.',
    },
    {
      title: 'Approve Viewer',
      done: viewerAuthorized,
      description: viewerAuthorized
        ? viewerConnected ? 'Approved Viewer is connected.' : 'Viewer is approved and may reconnect.'
        : viewerApprovalRequest ? 'Review the pending access request.' : 'Scan or enter the pairing credential, then approve the request.',
    },
    {
      title: 'Screen stream',
      done: streamReady,
      description: streamReady ? 'Screen is streaming.' : viewerConnected ? 'Start sharing the primary display.' : 'Connect an approved Viewer first.',
    },
    {
      title: 'Remote pointer',
      done: remoteControlEnabled,
      description: remoteControlEnabled ? 'Pointer control is enabled.' : 'Optional; enable it after streaming is ready.',
    },
  ]
  const setupCompleted = setupSteps.filter((step) => step.done).length
  const scrollToSetupSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  let nextSetupAction: { label: string; disabled: boolean; onClick: () => void } = {
    label: 'Session ready', disabled: true, onClick: () => {},
  }
  if (!networkStatus.mobileAccessEnabled) {
    nextSetupAction = { label: 'Mobile access unavailable', disabled: true, onClick: () => {} }
  } else if (!pairingReady) {
    nextSetupAction = pairingStatus === 'connecting'
      ? { label: 'Connecting to pairing service…', disabled: true, onClick: () => {} }
      : { label: 'Generate pairing code', disabled: false, onClick: generateConnectionCode }
  } else if (viewerApprovalRequest) {
    nextSetupAction = { label: 'Review Viewer request', disabled: false, onClick: () => scrollToSetupSection('viewer-approval-section') }
  } else if (!viewerAuthorized) {
    nextSetupAction = { label: 'Show pairing details', disabled: false, onClick: () => scrollToSetupSection('pairing-section') }
  } else if (!viewerConnected) {
    nextSetupAction = { label: 'Waiting for approved Viewer…', disabled: true, onClick: () => {} }
  } else if (!streamReady) {
    nextSetupAction = streamStatus === 'capturing' || streamStatus === 'connecting'
      ? { label: 'Connecting screen stream…', disabled: true, onClick: () => {} }
      : { label: 'Start sharing', disabled: false, onClick: () => { void startSharing() } }
  } else if (!nativeHostAvailable || !controlChannelReady) {
    nextSetupAction = { label: 'Remote control unavailable', disabled: true, onClick: () => {} }
  } else if (!remoteControlEnabled) {
    nextSetupAction = { label: 'Enable remote pointer', disabled: false, onClick: toggleRemoteControl }
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-5 p-4 sm:space-y-8 sm:p-6 lg:p-8">

      {/* Page heading */}
      <header className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight break-words sm:text-2xl">
          Welcome to PocketDesk
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Connect your phone and mirror your Windows computer.
        </p>
      </header>

      <section className="rounded-2xl border border-slate-800 bg-slate-950 p-4 sm:p-5" aria-labelledby="setup-progress-title">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 id="setup-progress-title" className="font-semibold">Session setup</h2>
            <p className="mt-1 text-sm text-slate-400">{setupCompleted} of 4 steps complete · Remote pointer control is optional.</p>
          </div>
          <button
            type="button"
            onClick={nextSetupAction.onClick}
            disabled={nextSetupAction.disabled}
            className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {nextSetupAction.label}
          </button>
        </div>
        <ol className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {setupSteps.map((step, index) => (
            <li key={step.title} className={`flex items-start gap-3 rounded-xl border p-3 ${step.done ? 'border-emerald-800/60 bg-emerald-500/5' : 'border-slate-800 bg-slate-900/60'}`}>
              {step.done
                ? <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                : <Circle className={`mt-0.5 h-5 w-5 shrink-0 ${index === setupCompleted ? 'text-blue-400' : 'text-slate-600'}`} />}
              <div className="min-w-0">
                <p className="text-sm font-medium">{index + 1}. {step.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{step.description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Computer status */}
      <section className="flex min-w-0 flex-col items-start gap-4 rounded-2xl border border-slate-800 bg-slate-950 p-4 sm:flex-row sm:items-center sm:gap-5 sm:p-6">

        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 sm:h-16 sm:w-16">
          <Monitor className="h-8 w-8 text-blue-400 sm:h-9 sm:w-9" />
        </div>

        <div className="w-full min-w-0">
          <h2 className="font-semibold">This computer</h2>

          <p className="mt-1 text-sm text-slate-400">
            Windows desktop
            {networkStatus.status === 'ready' &&
              ` · ${networkStatus.network?.ssid}`}
          </p>

          <div
            className={`mt-3 flex min-w-0 items-start gap-2 text-sm ${
              networkStatus.status === 'ready' && networkStatus.trusted
                ? 'text-emerald-400'
                : 'text-amber-400'
            }`}
          >
            <Wifi className="mt-0.5 h-4 w-4 shrink-0" />

            <span className="min-w-0 break-words">
              {networkStatus.status === 'ready'
                ? networkStatus.mobileAccessEnabled
                  ? `Trusted network · Mobile access enabled · ${publicViewerUrl() ? 'Hosted HTTPS/WSS encrypted' : networkStatus.transport?.networkProtocol === 'https:' ? 'HTTPS/WSS encrypted' : 'HTTP/WS unencrypted'}`
                  : 'Network detected · Mobile access disabled'
                : networkStatus.message || 'Network detection pending'}
            </span>
          </div>
        </div>
      </section>

      {/* Connection section */}
      <section id="pairing-section" className="w-full min-w-0 rounded-2xl border border-slate-800 bg-slate-950 p-4 sm:p-6">

        <div className="mb-5 min-w-0 sm:mb-6">
          <h2 className="text-lg font-semibold">Connect your phone</h2>

          <p className="mt-1 text-sm leading-relaxed text-slate-400">
            Generate a connection code or scan a QR code from your phone.
          </p>
        </div>

        <div className="grid w-full min-w-0 grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">

          {/* QR code */}
          <div className="flex min-h-56 w-full min-w-0 flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-900 p-4 text-center sm:min-h-64 sm:p-6">

            {qrValue ? (
              <>
                <div className="rounded-lg bg-white p-3">
                  <QRCodeSVG
                    value={qrValue}
                    size={180}
                    level="M"
                    includeMargin
                  />
                </div>

                <h3 className="mt-4 font-medium">Scan to connect</h3>

                <p className="mt-2 max-w-full text-sm leading-relaxed text-slate-500">
                  Scan this code with your phone, then tap Connect.
                </p>
              </>
            ) : (
              <>
                <QrCode className="mb-4 h-12 w-12 shrink-0 text-slate-500 sm:h-14 sm:w-14" />

                <h3 className="font-medium">QR connection</h3>

                <p className="mt-2 max-w-full text-sm leading-relaxed text-slate-500">
                  Your QR code will appear here after generating a connection code.
                </p>
              </>
            )}
          </div>

          {/* Manual pairing */}
          <div className="flex min-h-56 w-full min-w-0 flex-col items-center justify-center rounded-xl bg-slate-900 p-4 text-center sm:min-h-64 sm:p-6">

            <Smartphone className="mb-4 h-10 w-10 shrink-0 text-blue-400" />

            <h3 className="font-medium">Manual pairing</h3>

            {pairingCode && (
              <>
                <p className="mt-4 text-3xl font-bold tracking-[0.3em] text-white">
                  {pairingCode}
                </p>
                {pairingCredentialValue && (
                  <div className="mt-4 w-full max-w-xl rounded-lg border border-slate-700 bg-slate-950 p-3">
                    <p className="text-xs font-medium text-slate-400">
                      One-time pairing credential · expires in 5 minutes
                    </p>
                    <p className="mt-2 break-all font-mono text-sm text-white">
                      {pairingCredentialValue}
                    </p>
                    <button
                      type="button"
                      onClick={copyPairingCredential}
                      className="mt-3 rounded-md border border-slate-600 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      Copy full credential
                    </button>
                  </div>
                )}
              </>
            )}

            <p className="mt-3 max-w-full text-sm leading-relaxed text-slate-400">
              {pairingMessage}
            </p>

            <button
              type="button"
              onClick={generateConnectionCode}
              disabled={
                !networkStatus.mobileAccessEnabled ||
                pairingStatus === 'connecting' ||
                pairingStatus === 'waiting' ||
                pairingStatus === 'connected'
              }
              className="mt-6 flex max-w-full flex-wrap items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50 sm:px-5"
            >
              <span>
                {pairingStatus === 'connecting'
                  ? 'Connecting...'
                  : pairingStatus === 'waiting'
                    ? 'Waiting for phone...'
                    : pairingStatus === 'connected'
                      ? 'Phone connected'
                      : pairingStatus === 'error'
                        ? 'Try again'
                        : 'Generate connection code'}
              </span>

              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>

            {pairingCode && !viewerAuthorized && (
              <button
                type="button"
                onClick={generateNewPairingCredential}
                disabled={
                  !networkStatus.mobileAccessEnabled ||
                  pairingStatus === 'connecting' ||
                  pairingStatus === 'connected' ||
                  viewerApprovalRequest !== null
                }
                className="mt-3 rounded-lg border border-slate-600 px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Generate a new one-time key
              </button>
            )}

            {pairingStatus === 'error' && (
              <p className="mt-3 text-xs text-red-400">
                {pairingMessage}
              </p>
            )}
          </div>
        </div>
      </section>

      {viewerApprovalRequest && (
        <section
          id="viewer-approval-section"
          aria-live="assertive"
          className="w-full rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-amber-400" />
            <div className="min-w-0">
              <h2 className="font-semibold text-white">
                Approve device connection
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                A device has presented the one-time pairing credential and is requesting access.
                The credential does not identify the device. Approve only when you
                initiated this connection and trust the person holding the phone.
              </p>
              <p className="mt-2 text-xs text-slate-400">
                This request expires automatically after approximately one minute.
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => decideViewerAccess(false)}
              disabled={approvalAction !== null}
              className="rounded-lg border border-slate-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {approvalAction === 'reject' ? 'Declining...' : 'Decline'}
            </button>
            <button
              type="button"
              onClick={() => decideViewerAccess(true)}
              disabled={approvalAction !== null}
              className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {approvalAction === 'approve' ? 'Approving...' : 'Approve and connect'}
            </button>
          </div>
        </section>
      )}

      {/* Screen sharing */}
      <section id="screen-sharing-section" className="w-full min-w-0 rounded-2xl border border-slate-800 bg-slate-950 p-4 sm:p-6">

        <div className="flex items-center gap-3">
          <Video className="h-6 w-6 text-blue-400" />

          <div>
            <h2 className="font-semibold">Screen sharing</h2>

            <p className="mt-1 text-sm text-slate-400">
              Share your Windows screen with the connected phone.
            </p>
          </div>
        </div>

        <div className="mt-5 overflow-hidden rounded-xl border border-slate-800 bg-black">
          <video
            ref={previewRef}
            autoPlay
            muted
            playsInline
            className={`aspect-video w-full object-contain ${
              streamStatus === 'idle' ? 'hidden' : 'block'
            }`}
          />

          {streamStatus === 'idle' && (
            <div className="flex aspect-video flex-col items-center justify-center gap-3 text-slate-500">
              <Monitor className="h-12 w-12" />
              <p className="text-sm">Screen preview will appear here.</p>
            </div>
          )}
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-400">
          {streamMessage}
        </p>

        <p className="mt-2 break-words text-xs text-yellow-400">
          {webrtcDiagnostics}
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={startSharing}
            disabled={
              !pairingCode ||
              !viewerAuthorized ||
              !['waiting', 'connected'].includes(pairingStatus) ||
              streamStatus === 'capturing' ||
              streamStatus === 'connecting' ||
              streamStatus === 'streaming'
            }
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            Start sharing
          </button>

          <button
            type="button"
            onClick={stopSharing}
            disabled={streamStatus === 'idle'}
            className="flex items-center gap-2 rounded-lg border border-slate-700 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Square className="h-4 w-4" />
            Stop sharing
          </button>
        </div>

        <div id="remote-pointer-section" className="mt-6 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Remote pointer control</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                {nativeHostAvailable
                  ? 'Primary display only. The approved phone can move the pointer and use left or right click while enabled.'
                  : 'Available in the Windows Host app. Pointer movement and left or right click only.'}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleRemoteControl}
              disabled={!nativeHostAvailable || !viewerAuthorized || !viewerConnected || streamStatus !== 'streaming'}
              className={`rounded-lg px-4 py-2.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${remoteControlEnabled ? 'bg-amber-600 text-white hover:bg-amber-500' : 'bg-emerald-600 text-white hover:bg-emerald-500'}`}
            >
              {remoteControlEnabled ? 'Disable remote control' : 'Enable remote control'}
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {remoteControlEnabled
              ? controlChannelReady
                ? 'Control is enabled for this approved session.'
                : 'Control is enabled on the laptop; waiting for the phone control channel.'
              : !nativeHostAvailable
                ? 'Remote control is available in the installed Windows app.'
                : !viewerAuthorized
                  ? 'Approve the phone connection first.'
                  : !viewerConnected
                    ? 'Wait for the approved phone to connect.'
                    : streamStatus !== 'streaming'
                      ? 'Start screen sharing and wait for the live video.'
                      : 'Control stays off until you enable it here.'}
          </p>
        </div>
      </section>

      {/* Remote session */}
      <section className="w-full min-w-0 rounded-2xl border border-slate-800 bg-slate-950 p-4 sm:p-6">

        <div className="flex min-w-0 items-start gap-3">
          <ShieldCheck className="mt-1 h-6 w-6 shrink-0 text-emerald-400" />

          <div className="min-w-0">
            <h2 className="font-semibold">Remote session</h2>

            <p className="mt-1 break-words text-sm leading-relaxed text-slate-400">
              {streamStatus === 'streaming'
                ? 'Your phone is receiving the laptop screen.'
                : viewerConnected
                  ? 'Your phone is paired. Screen sharing is not connected yet.'
                  : viewerAuthorized
                    ? 'An approved phone can reconnect, but it is not currently connected.'
                    : 'No phone is currently connected.'}
            </p>
          </div>
        </div>

        {viewerAuthorized && (
          <div className="mt-5 flex flex-col gap-3 rounded-xl border border-red-500/30 bg-red-500/5 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">Approved viewer access</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Revoke the approved viewer credential. The phone will be disconnected if online and must be approved again to reconnect.
              </p>
            </div>
            <button
              type="button"
              onClick={revokeViewerAccess}
              disabled={revokingViewer}
              className="shrink-0 rounded-lg border border-red-500/50 px-4 py-2.5 text-sm font-medium text-red-300 transition-colors hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {revokingViewer ? 'Revoking access...' : 'Revoke device access'}
            </button>
          </div>
        )}
      </section>

    </div>
  )
}

export default HomePage
