
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import { Monitor, Wifi, WifiOff, Play, RefreshCw, Maximize2, Minimize2, Keyboard } from 'lucide-react'
import {
  createViewerPointerButton,
  createViewerPointerMove,
  createViewerKey,
  createViewerText,
  createViewerWheel,
  parseHostControlState,
} from '../../services/remote-input/protocol.mjs'
import { mapViewerPointer } from '../../services/remote-input/pointer-mapper.mjs'
import { insertedText } from '../../services/remote-input/text-delta.mjs'
import {
  DEFAULT_ICE_SERVERS,
  parseIceServers,
  parseIceTransportPolicy,
  summarizeIceCandidate,
  collectIceCandidatePairStats,
} from '../../services/webrtc/ice'
import { backendWebSocketUrl } from '../../services/runtime-endpoints'

type ViewerStatus =
  | 'idle'
  | 'connecting'
  | 'joining'
  | 'waiting'
  | 'streaming'
  | 'reconnecting'
  | 'error'

type SignalMessage = {
  type: string
  code?: string
  token?: string
  errorCode?: string
  requestId?: string
  expiresAt?: number
  payload?: RTCSessionDescriptionInit | RTCIceCandidateInit | null
  iceServers?: unknown
  iceTransportPolicy?: unknown
  message?: string
}

const MAX_RECONNECT_DELAY = 15000
type LockableScreenOrientation = ScreenOrientation & {
  lock?: (orientation: OrientationLockType) => Promise<void>
}
const viewerTokenStorageKey = (code: string) =>
  `laptop-screen-mirror-viewer-token:${code}`

function ViewerPage() {
  const viewerShellRef = useRef<HTMLElement>(null)
  const orientationLockAttemptedRef = useRef(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const mobileKeyboardRef = useRef<HTMLTextAreaElement>(null)
  const mobileKeyboardComposingRef = useRef(false)
  const mobileKeyboardValueRef = useRef('')
  const socketRef = useRef<WebSocket | null>(null)
  const peerRef = useRef<RTCPeerConnection | null>(null)
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([])
  const iceServersRef = useRef<RTCIceServer[]>(
    DEFAULT_ICE_SERVERS.map((server) => ({ ...server }))
  )
  const iceTransportPolicyRef = useRef<RTCIceTransportPolicy>('all')
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reconnectAttemptsRef = useRef(0)
  const shouldReconnectRef = useRef(false)
  const joinedRef = useRef(false)
  const roomCodeRef = useRef('')
  const viewerTokenRef = useRef('')
  const pairingCredentialRef = useRef('')
  const controlChannelRef = useRef<RTCDataChannel | null>(null)
  const remoteControlEnabledRef = useRef(false)
  const pressedButtonsRef = useRef(new Set<'left' | 'right'>())
  const pressedKeysRef = useRef(new Set<string>())
  const lastPointerMoveRef = useRef(0)
  const touchPointersRef = useRef(new Map<number, { startX: number; startY: number; lastX: number; lastY: number; startedAt: number; mode: 'pending' | 'scroll' | 'drag' }>())
  const pendingTapRef = useRef<{ x: number; y: number; at: number; timer: ReturnType<typeof setTimeout> } | null>(null)

  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const lastPongRef = useRef(0)
  const reconnectingFromWatchdogRef = useRef(false)
  const connectServerRef = useRef<(() => void) | null>(null)
  const handleOfferRef = useRef<((offer: RTCSessionDescriptionInit) => Promise<void>) | null>(null)

  const [pairingCredentialInput, setPairingCredentialInput] = useState(() => {
    const code = new URLSearchParams(window.location.search).get('code') || ''
    const credential = new URLSearchParams(window.location.hash.slice(1)).get('credential') || ''
    const combined = `${code}.${credential}`
    return /^\d{6}\.[A-Za-z0-9_-]{32,64}$/.test(combined) ? combined : ''
  })

  const [status, setStatus] = useState<ViewerStatus>('idle')
  const [message, setMessage] = useState(
    'Enter the complete one-time credential displayed on your laptop.'
  )
  const [videoReady, setVideoReady] = useState(false)
  const [playbackBlocked, setPlaybackBlocked] = useState(false)
  const [remoteControlEnabled, setRemoteControlEnabled] = useState(false)
  const [remoteTextFieldFocused, setRemoteTextFieldFocused] = useState(false)
  const [mobileKeyboardOpen, setMobileKeyboardOpen] = useState(false)
  const [viewerFullscreen, setViewerFullscreen] = useState(false)
  const [landscapeLockUnavailable, setLandscapeLockUnavailable] = useState(false)
  useEffect(() => {
    const syncFullscreen = () => {
      const isFullscreen = document.fullscreenElement === viewerShellRef.current
      setViewerFullscreen(isFullscreen)
      if (!isFullscreen && orientationLockAttemptedRef.current) {
        try { screen.orientation.unlock() } catch { /* The browser may have released the lock itself. */ }
        orientationLockAttemptedRef.current = false
      }
      if (!isFullscreen) setLandscapeLockUnavailable(false)
    }
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => document.removeEventListener('fullscreenchange', syncFullscreen)
  }, [])

  const toggleViewerFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else {
        await viewerShellRef.current?.requestFullscreen()
        const orientation = screen.orientation as LockableScreenOrientation | undefined
        if (document.fullscreenElement === viewerShellRef.current && orientation?.lock) {
          orientationLockAttemptedRef.current = true
          try {
            await orientation.lock('landscape')
            setLandscapeLockUnavailable(false)
          } catch {
            orientationLockAttemptedRef.current = false
            setLandscapeLockUnavailable(true)
          }
        } else {
          setLandscapeLockUnavailable(true)
        }
      }
    } catch {
      setMessage('Full screen is unavailable in this browser.')
    }
  }

  const sendPointerButton = useCallback((button: 'left' | 'right', pressed: boolean) => {
    const channel = controlChannelRef.current
    const message = createViewerPointerButton(button, pressed)
    if (channel?.readyState === 'open' && remoteControlEnabledRef.current && message) {
      channel.send(message)
    }
    if (pressed) pressedButtonsRef.current.add(button)
    else pressedButtonsRef.current.delete(button)
  }, [])

  const releasePointerButtons = useCallback(() => {
    for (const button of pressedButtonsRef.current) sendPointerButton(button, false)
  }, [sendPointerButton])

  const getVideoPointerPosition = useCallback((event: ReactPointerEvent<HTMLVideoElement>) => {
    return mapViewerPointer(
      event.clientX,
      event.clientY,
      event.currentTarget.getBoundingClientRect(),
      event.currentTarget.videoWidth,
      event.currentTarget.videoHeight,
      viewerFullscreen ? 'fill' : 'contain'
    )
  }, [viewerFullscreen])

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLVideoElement>) => {
    if (event.pointerType === 'touch') {
      const touch = touchPointersRef.current.get(event.pointerId)
      if (!touch || !remoteControlEnabledRef.current) return
      const distance = Math.hypot(event.clientX - touch.startX, event.clientY - touch.startY)
      if (touch.mode === 'pending' && distance > 8) {
        if (performance.now() - touch.startedAt >= 450) {
          touch.mode = 'drag'
          if (pendingTapRef.current) {
            clearTimeout(pendingTapRef.current.timer)
            pendingTapRef.current = null
          }
        } else {
          touch.mode = 'scroll'
          if (pendingTapRef.current) {
            clearTimeout(pendingTapRef.current.timer)
            pendingTapRef.current = null
          }
        }
      }
      if (touch.mode === 'scroll') {
        const delta = Math.max(-1200, Math.min(1200, Math.round((touch.lastY - event.clientY) * 2)))
        const wheel = delta ? createViewerWheel(delta) : null
        if (wheel && controlChannelRef.current?.readyState === 'open') controlChannelRef.current.send(wheel)
      } else if (touch.mode === 'drag') {
        const position = getVideoPointerPosition(event)
        const move = position && createViewerPointerMove(position.x, position.y)
        if (move && controlChannelRef.current?.readyState === 'open') controlChannelRef.current.send(move)
      }
      touch.lastX = event.clientX
      touch.lastY = event.clientY
      return
    }
    if (!remoteControlEnabledRef.current) return
    const now = performance.now()
    if (now - lastPointerMoveRef.current < 33) return
    const position = getVideoPointerPosition(event)
    if (!position) return
    const message = createViewerPointerMove(position.x, position.y)
    if (message && controlChannelRef.current?.readyState === 'open') {
      controlChannelRef.current.send(message)
      lastPointerMoveRef.current = now
    }
  }, [getVideoPointerPosition])

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLVideoElement>) => {
    if (event.pointerType === 'touch') {
      event.preventDefault()
      if (!remoteControlEnabledRef.current) return
      event.currentTarget.setPointerCapture(event.pointerId)
      const now = performance.now()
      touchPointersRef.current.set(event.pointerId, {
        startX: event.clientX, startY: event.clientY, lastX: event.clientX, lastY: event.clientY,
        startedAt: now, mode: 'pending',
      })
      return
    }
    if (!remoteControlEnabledRef.current || (event.button !== 0 && event.button !== 2)) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const position = getVideoPointerPosition(event)
    const channel = controlChannelRef.current
    const move = position && createViewerPointerMove(position.x, position.y)
    if (move && channel?.readyState === 'open') channel.send(move)
    sendPointerButton(event.button === 2 ? 'right' : 'left', true)
  }, [getVideoPointerPosition, releasePointerButtons, sendPointerButton])

  const handlePointerUp = useCallback((event: ReactPointerEvent<HTMLVideoElement>) => {
    if (event.pointerType === 'touch') {
      const touch = touchPointersRef.current.get(event.pointerId)
      touchPointersRef.current.delete(event.pointerId)
      event.preventDefault()
      if (!touch || !remoteControlEnabledRef.current || touch.mode !== 'pending') return
      const elapsed = performance.now() - touch.startedAt
      if (elapsed >= 450) return
      const position = getVideoPointerPosition(event)
      if (!position) return
      const now = performance.now()
      const isDoubleTap = pendingTapRef.current !== null && now - pendingTapRef.current.at <= 300
      if (pendingTapRef.current) {
        clearTimeout(pendingTapRef.current.timer)
        pendingTapRef.current = null
      }
      if (isDoubleTap) {
        const move = createViewerPointerMove(position.x, position.y)
        if (move && controlChannelRef.current?.readyState === 'open') controlChannelRef.current.send(move)
        sendPointerButton('right', true)
        sendPointerButton('right', false)
      } else {
        const move = createViewerPointerMove(position.x, position.y)
        if (move && controlChannelRef.current?.readyState === 'open') controlChannelRef.current.send(move)
        sendPointerButton('left', true)
        sendPointerButton('left', false)
        const tap = { x: position.x, y: position.y, at: now, timer: window.setTimeout(() => {
          if (pendingTapRef.current === tap) pendingTapRef.current = null
        }, 300) }
        pendingTapRef.current = tap
      }
      return
    }
    if (event.button !== 0 && event.button !== 2) return
    if (!pressedButtonsRef.current.has(event.button === 2 ? 'right' : 'left')) return
    event.preventDefault()
    sendPointerButton(event.button === 2 ? 'right' : 'left', false)
  }, [getVideoPointerPosition, sendPointerButton])

  const handlePointerCancel = useCallback((event: ReactPointerEvent<HTMLVideoElement>) => {
    if (event.pointerType === 'touch') {
      touchPointersRef.current.delete(event.pointerId)
    }
    releasePointerButtons()
  }, [releasePointerButtons])

  const sendKey = useCallback((key: string, pressed: boolean) => {
    const channel = controlChannelRef.current
    const message = createViewerKey(key, pressed)
    if (channel?.readyState === 'open' && remoteControlEnabledRef.current && message) channel.send(message)
    if (pressed) pressedKeysRef.current.add(key)
    else pressedKeysRef.current.delete(key)
  }, [])

  const releaseKeys = useCallback(() => {
    for (const key of pressedKeysRef.current) sendKey(key, false)
  }, [sendKey])

  const handleKeyDown = useCallback((event: ReactKeyboardEvent<HTMLVideoElement>) => {
    if (!remoteControlEnabledRef.current || event.repeat) return
    event.preventDefault()
    sendKey(event.key, true)
  }, [sendKey])

  const handleKeyUp = useCallback((event: ReactKeyboardEvent<HTMLVideoElement>) => {
    if (!pressedKeysRef.current.has(event.key)) return
    event.preventDefault()
    sendKey(event.key, false)
  }, [sendKey])

  const handleWheel = useCallback((event: ReactWheelEvent<HTMLVideoElement>) => {
    if (!remoteControlEnabledRef.current) return
    event.preventDefault()
    const message = createViewerWheel(Math.max(-1200, Math.min(1200, Math.round(event.deltaY))))
    if (message && controlChannelRef.current?.readyState === 'open') controlChannelRef.current.send(message)
  }, [])

  const sendMobileText = (text: string) => {
    const channel = controlChannelRef.current
    const message = createViewerText(text)
    if (remoteControlEnabledRef.current && channel?.readyState === 'open' && message) channel.send(message)
  }

  const [webrtcDiagnostics, setWebrtcDiagnostics] = useState(
    'WebRTC diagnostics: Not started'
  )

  const updateStatus = useCallback(
    (nextStatus: ViewerStatus, nextMessage: string) => {
      setStatus(nextStatus)
      setMessage(nextMessage)
    },
    []
  )

  const sendSignal = useCallback(
    (type: string, payload?: unknown) => {
      const socket = socketRef.current

      if (!socket || socket.readyState !== WebSocket.OPEN) {
        return false
      }

      socket.send(JSON.stringify({ type, payload }))
      return true
    },
    []
  )

  const closePeerConnection = useCallback(() => {
    const pc = peerRef.current

    if (pc) {
      const controlChannel = controlChannelRef.current
      if (controlChannel) {
        controlChannel.onopen = null
        controlChannel.onclose = null
        controlChannel.onmessage = null
        controlChannel.close()
      }
      controlChannelRef.current = null
      remoteControlEnabledRef.current = false
      pressedButtonsRef.current.clear()
      pressedKeysRef.current.clear()
      setRemoteControlEnabled(false)
      pc.ontrack = null
      pc.ondatachannel = null
      pc.onicecandidate = null
      pc.onconnectionstatechange = null
      pc.oniceconnectionstatechange = null
      pc.onicegatheringstatechange = null
      pc.onsignalingstatechange = null
      pc.onicecandidateerror = null

      pc.close()
      peerRef.current = null
    }

    pendingCandidatesRef.current = []
    setVideoReady(false)
    setPlaybackBlocked(false)

    if (videoRef.current) {
      videoRef.current.pause()
      videoRef.current.srcObject = null
    }
  }, [])

  const connectServer = useCallback(() => {
    if (!shouldReconnectRef.current || !roomCodeRef.current) {
      return
    }

    const existingSocket = socketRef.current

    if (
      existingSocket &&
      (existingSocket.readyState === WebSocket.OPEN ||
        existingSocket.readyState === WebSocket.CONNECTING)
    ) {
      return
    }

    updateStatus('connecting', 'Connecting to the laptop...')

    const socket = new WebSocket(backendWebSocketUrl('/ws'))

    socketRef.current = socket

    socket.onopen = () => {
      if (socketRef.current !== socket) return

      socket.send(
        JSON.stringify({
          type: 'join-viewer',
          code: roomCodeRef.current,
          token: viewerTokenRef.current || undefined,
          pairingCredential: pairingCredentialRef.current || undefined,
        })
      )

      joinedRef.current = false

      if (heartbeatTimerRef.current) {
        clearInterval(heartbeatTimerRef.current)
      }

      // Older servers relay app-ping without answering. Enable timeout recovery
      // only after the server proves it supports app-pong.
      lastPongRef.current = 0
      reconnectingFromWatchdogRef.current = false

      heartbeatTimerRef.current = setInterval(() => {
        if (socketRef.current !== socket) return

        if (socket.readyState !== WebSocket.OPEN) return

        const elapsed = Date.now() - lastPongRef.current

        if (lastPongRef.current > 0 && elapsed > 25000) {
          console.warn('[VIEWER] Heartbeat timeout. Reconnecting...')

          if (heartbeatTimerRef.current) {
            clearInterval(heartbeatTimerRef.current)
            heartbeatTimerRef.current = null
          }

          reconnectingFromWatchdogRef.current = true
          socketRef.current = null
          joinedRef.current = false

          socket.onopen = null
          socket.onmessage = null
          socket.onerror = null
          socket.onclose = null

          socket.close()
          closePeerConnection()

          updateStatus(
            'reconnecting',
            'Connection lost. Reconnecting automatically...'
          )

          if (shouldReconnectRef.current && roomCodeRef.current && !reconnectTimerRef.current) {
            reconnectTimerRef.current = setTimeout(() => {
              reconnectTimerRef.current = null
              reconnectingFromWatchdogRef.current = false
              connectServerRef.current?.()
            }, 1000)
          }

          return
        }

        socket.send(JSON.stringify({
          type: 'app-ping',
          sentAt: Date.now()
        }))
      }, 10000)

      updateStatus(
        'joining',
        'Connecting to your laptop...'
      )
    }

    socket.onmessage = async (event) => {
      if (socketRef.current !== socket) return

      try {
        const data = JSON.parse(event.data) as SignalMessage

        switch (data.type) {
          case 'ice-server-config': {
            const iceServers = parseIceServers(data.iceServers)
            const iceTransportPolicy = parseIceTransportPolicy(data.iceTransportPolicy)

            if (!iceServers || !iceTransportPolicy) {
              console.error('[VIEWER] Ignoring invalid ICE server configuration from the signaling server.')
              break
            }

            iceServersRef.current = iceServers
            iceTransportPolicyRef.current = iceTransportPolicy
            console.info(`[VIEWER] ICE configuration received (${iceServers.length} server entries, policy: ${iceTransportPolicy}).`)
            break
          }

          case 'app-pong': {
            lastPongRef.current = Date.now()
            break
          }

          case 'viewer-approval-pending': {
            joinedRef.current = false
            updateStatus(
              'waiting',
              'Access request sent. Approve this connection on the laptop.'
            )
            break
          }

          case 'pairing-rejection': {
            shouldReconnectRef.current = false
            joinedRef.current = false
            closePeerConnection()
            updateStatus('error', 'This pairing code has expired. Scan the new QR code shown on the Windows app.')
            break
          }

          case 'viewer-rejected': {
            shouldReconnectRef.current = false
            joinedRef.current = false

            if (reconnectTimerRef.current) {
              clearTimeout(reconnectTimerRef.current)
              reconnectTimerRef.current = null
            }

            closePeerConnection()
            updateStatus(
              'error',
              'The laptop owner declined this connection request.'
            )
            break
          }

          case 'viewer-approval-timeout': {
            shouldReconnectRef.current = false
            joinedRef.current = false

            if (reconnectTimerRef.current) {
              clearTimeout(reconnectTimerRef.current)
              reconnectTimerRef.current = null
            }

            closePeerConnection()
            updateStatus(
              'error',
              'The approval request expired. Return to the laptop and try again.'
            )
            break
          }

          case 'host-unavailable':
          case 'viewer-approval-cancelled': {
            shouldReconnectRef.current = false
            joinedRef.current = false

            if (reconnectTimerRef.current) {
              clearTimeout(reconnectTimerRef.current)
              reconnectTimerRef.current = null
            }

            closePeerConnection()
            updateStatus(
              'error',
              'The laptop went offline before approving the connection. Try again.'
            )
            break
          }

          case 'viewer-joined': {
            if (data.token) {
              viewerTokenRef.current = data.token

              try {
                sessionStorage.setItem(
                  viewerTokenStorageKey(roomCodeRef.current),
                  data.token
                )
              } catch (error) {
                console.error(
                  '[VIEWER] Unable to store the approved session token:',
                  error
                )
              }
            }

            joinedRef.current = true
            reconnectAttemptsRef.current = 0
            pairingCredentialRef.current = ''
            setPairingCredentialInput('')

            updateStatus(
              'waiting',
              'Laptop connected. Waiting for screen sharing...'
            )
            break
          }

          case 'host-resumed': {
            joinedRef.current = true
            reconnectAttemptsRef.current = 0

            closePeerConnection()

            updateStatus(
              'waiting',
              'Laptop reconnected. Waiting for screen sharing to resume...'
            )
            break
          }

          case 'offer': {
            if (data.payload) {
              await handleOfferRef.current?.(
                data.payload as RTCSessionDescriptionInit
              )
            }
            break
          }

          case 'ice-candidate': {
            if (!data.payload) {
              console.warn('[VIEWER] ICE candidate ignored: no payload')
              break
            }

            const candidate = data.payload as RTCIceCandidateInit
            const pc = peerRef.current

            console.log(
              '[VIEWER] Received remote ICE candidate:',
              summarizeIceCandidate(candidate)
            )

            if (pc?.remoteDescription) {
              await pc.addIceCandidate(candidate)
              console.log('[VIEWER] Remote ICE candidate added successfully')
            } else {
              pendingCandidatesRef.current.push(candidate)
              console.log('[VIEWER] Remote ICE candidate queued')
            }

            break
          }

          case 'stop-sharing': {
            closePeerConnection()

            updateStatus(
              'waiting',
              'Laptop stopped screen sharing. Waiting for the next stream...'
            )
            break
          }

          case 'host-disconnected': {
            // Keep the signaling socket open during the host recovery window.
            joinedRef.current = true
            closePeerConnection()

            updateStatus(
              'reconnecting',
              'Laptop temporarily disconnected. Waiting for it to reconnect...'
            )
            break
          }

          case 'viewer-revoked': {
            shouldReconnectRef.current = false
            joinedRef.current = false
            viewerTokenRef.current = ''
            pairingCredentialRef.current = ''
            setPairingCredentialInput('')

            if (heartbeatTimerRef.current) {
              clearInterval(heartbeatTimerRef.current)
              heartbeatTimerRef.current = null
            }

            if (reconnectTimerRef.current) {
              clearTimeout(reconnectTimerRef.current)
              reconnectTimerRef.current = null
            }

            try {
              sessionStorage.removeItem(
                viewerTokenStorageKey(roomCodeRef.current)
              )
            } catch (error) {
              console.error('[VIEWER] Unable to clear revoked session token:', error)
            }

            closePeerConnection()

            const revokedSocket = socketRef.current
            socketRef.current = null

            if (revokedSocket) {
              revokedSocket.onclose = null
              revokedSocket.close()
            }

            updateStatus(
              'error',
              'The laptop owner revoked this session. Connect again to request access.'
            )
            break
          }

          case 'room-expired': {
            shouldReconnectRef.current = false
            joinedRef.current = false

            try {
              sessionStorage.removeItem(
                viewerTokenStorageKey(roomCodeRef.current)
              )
            } catch (error) {
              console.error('[VIEWER] Unable to clear expired session token:', error)
            }

            viewerTokenRef.current = ''
            roomCodeRef.current = ''

            if (reconnectTimerRef.current) {
              clearTimeout(reconnectTimerRef.current)
              reconnectTimerRef.current = null
            }

            closePeerConnection()

            updateStatus(
              'error',
              'Pairing session expired. Enter a new code from your laptop.'
            )
            break
          }

          case 'error': {
            shouldReconnectRef.current = false
            joinedRef.current = false

            if (data.errorCode === 'PAIRING_CREDENTIAL_INVALID') {
              pairingCredentialRef.current = ''
              setPairingCredentialInput('')
            }

            if (
              data.message?.includes('Invalid viewer token') ||
              data.message?.includes('Viewer authentication failed')
            ) {
              viewerTokenRef.current = ''

              try {
                sessionStorage.removeItem(
                  viewerTokenStorageKey(roomCodeRef.current)
                )
              } catch (error) {
                console.error('[VIEWER] Unable to clear rejected session token:', error)
              }
            }

            if (reconnectTimerRef.current) {
              clearTimeout(reconnectTimerRef.current)
              reconnectTimerRef.current = null
            }

            closePeerConnection()

            updateStatus(
              'error',
              data.message || 'Unable to join the laptop.'
            )
            break
          }
        }
      } catch (error) {
        console.error('Viewer signaling error:', error)

        updateStatus(
          'error',
          'A connection error occurred. Try reconnecting.'
        )
      }
    }

    socket.onerror = () => {
      if (socketRef.current === socket) {
        updateStatus(
          'reconnecting',
          'Connection problem. Attempting to reconnect...'
        )
      }
    }

    socket.onclose = () => {
      if (socketRef.current !== socket) return

      if (heartbeatTimerRef.current) {
        clearInterval(heartbeatTimerRef.current)
        heartbeatTimerRef.current = null
      }

      socketRef.current = null
      joinedRef.current = false

      closePeerConnection()

      if (shouldReconnectRef.current && roomCodeRef.current) {
        updateStatus(
          'reconnecting',
          'Connection interrupted. Reconnecting automatically...'
        )

        if (!reconnectTimerRef.current) {
          const delay = Math.min(
            1000 * Math.pow(2, reconnectAttemptsRef.current),
            MAX_RECONNECT_DELAY
          )

          reconnectAttemptsRef.current += 1

          reconnectTimerRef.current = setTimeout(() => {
            reconnectTimerRef.current = null
            connectServerRef.current?.()
          }, delay)
        }
      } else {
        updateStatus(
          'error',
          'Disconnected from the laptop.'
        )
      }
    }
  }, [closePeerConnection, updateStatus])

  const handleOffer = useCallback(
    async (offer: RTCSessionDescriptionInit) => {
      closePeerConnection()

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        iceTransportPolicy: iceTransportPolicyRef.current,
      })

      peerRef.current = pc

      pc.oniceconnectionstatechange = async () => {
        if (peerRef.current !== pc) return

        const info =
          `ICE: ${pc.iceConnectionState} | ` +
          `Connection: ${pc.connectionState}`

        console.log('[VIEWER]', info)
        setWebrtcDiagnostics(info)

        try {
          const pairs = await collectIceCandidatePairStats(pc)

          if (peerRef.current !== pc) return

          console.info(
            '[VIEWER] ICE candidate-pair stats:',
            pairs.length ? pairs : 'No candidate pair selected yet.'
          )
        } catch (error) {
          console.error(
            '[VIEWER] Failed to retrieve ICE statistics:',
            error
          )
        }
      }

      pc.onicegatheringstatechange = () => {
        console.log(
          '[VIEWER] ICE gathering:',
          pc.iceGatheringState
        )
      }

      pc.onsignalingstatechange = () => {
        console.log(
          '[VIEWER] Signaling:',
          pc.signalingState
        )
      }

      pc.onicecandidateerror = (event) => {
        console.error('[VIEWER] ICE candidate error:', {
          code: event.errorCode,
          message: event.errorText,
          url: event.url,
        })
      }

      pc.onicecandidate = (event) => {
        if (peerRef.current !== pc) return

        if (event.candidate) {
          console.log(
            '[VIEWER] ICE candidate:',
            summarizeIceCandidate(event.candidate)
          )

          sendSignal('ice-candidate', event.candidate.toJSON())
        }
      }

      pc.ondatachannel = (event) => {
        const controlChannel = event.channel
        if (controlChannel.label !== 'laptopscreenmirror-control-v1') {
          controlChannel.close()
          return
        }
        controlChannelRef.current?.close()
        controlChannelRef.current = controlChannel
        const requestControlState = () => {
          if (controlChannel.readyState === 'open') controlChannel.send('control-state-request')
        }
        controlChannel.onopen = requestControlState
        controlChannel.onmessage = (messageEvent) => {
          const state = parseHostControlState(messageEvent.data)
          if (!state) return
          remoteControlEnabledRef.current = state.enabled
          setRemoteControlEnabled(state.enabled)
          setRemoteTextFieldFocused(state.enabled && Boolean(state.textFieldFocused))
          if (state.enabled && state.textFieldFocused) mobileKeyboardRef.current?.focus({ preventScroll: true })
          if (!state.enabled) releasePointerButtons()
        }
        controlChannel.onclose = () => {
          if (controlChannelRef.current !== controlChannel) return
          controlChannelRef.current = null
          remoteControlEnabledRef.current = false
          setRemoteControlEnabled(false)
          releasePointerButtons()
        }
        if (controlChannel.readyState === 'open') requestControlState()
      }

      pc.ontrack = (event) => {
        if (peerRef.current !== pc) return

        console.log('[VIEWER] Remote track received:', {
          kind: event.track.kind,
          id: event.track.id,
          readyState: event.track.readyState,
          muted: event.track.muted,
          streams: event.streams.length,
          streamTracks: event.streams[0]?.getTracks().map(track => ({
            kind: track.kind,
            readyState: track.readyState,
          })),
        })

        const stream =
          event.streams?.[0] ??
          new MediaStream([event.track])

        const video = videoRef.current

        if (!video) {
          console.error('Viewer video element is unavailable.')
          return
        }

        video.srcObject = stream
        video.muted = true
        video.playsInline = true
        video.autoplay = true

        setVideoReady(true)

        video.play()
          .then(() => {
            if (peerRef.current !== pc) return

            setPlaybackBlocked(false)

            updateStatus(
              'streaming',
              'Screen mirroring is active.'
            )
          })
          .catch((error) => {
            if (peerRef.current !== pc) return

            console.warn('Autoplay blocked:', error)
            setPlaybackBlocked(true)

            updateStatus(
              'streaming',
              'Video is ready. Tap the video to start playback.'
            )
          })

        event.track.onunmute = () => {
          if (peerRef.current !== pc) return
          console.info(`[VIEWER] Remote ${event.track.kind} track started receiving media.`)
        }

        event.track.onended = () => {
          if (peerRef.current !== pc) return

          setVideoReady(false)
          setPlaybackBlocked(false)

          updateStatus(
            'waiting',
            'Screen sharing has stopped.'
          )
        }
      }

      pc.onconnectionstatechange = () => {
        if (peerRef.current !== pc) return

        switch (pc.connectionState) {
          case 'connecting':
            updateStatus(
              'waiting',
              'Establishing video connection...'
            )
            break

          case 'connected':
            updateStatus(
              'streaming',
              'Screen mirroring is active.'
            )
            break

          case 'disconnected':
            updateStatus(
              'reconnecting',
              'Video connection interrupted.'
            )
            break

          case 'failed':
            closePeerConnection()

            updateStatus(
              'error',
              'Video connection failed. Reconnect and try again.'
            )
            break
        }
      }

      try {
        await pc.setRemoteDescription(offer)

        const candidates = [...pendingCandidatesRef.current]
        pendingCandidatesRef.current = []

        for (const candidate of candidates) {
          if (peerRef.current !== pc) return

          await pc.addIceCandidate(candidate)
        }

        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)

        if (peerRef.current !== pc) return

        if (!sendSignal('answer', pc.localDescription)) {
          throw new Error('Unable to send the WebRTC answer.')
        }

        updateStatus(
          'waiting',
          'Answer sent. Establishing video connection...'
        )
      } catch (error) {
        console.error('Offer handling error:', error)

        if (peerRef.current === pc) {
          closePeerConnection()
        }

        updateStatus(
          'error',
          'Unable to establish video connection.'
        )
      }
    },
    [closePeerConnection, releasePointerButtons, sendSignal, updateStatus]
  )

  // WebSocket callbacks can outlive the render that created them. Keep these
  // callback references current without forward declarations or stale closures.
  useEffect(() => {
    connectServerRef.current = connectServer
    handleOfferRef.current = handleOffer
  }, [connectServer, handleOffer])

  const connectToLaptop = () => {
    const enteredCredential = pairingCredentialInput.trim()
    const credentialMatch = /^(\d{6})\.([A-Za-z0-9_-]{32,64})$/.exec(enteredCredential)

    if (!credentialMatch) {
      updateStatus(
        'error',
        'Enter the complete one-time credential from the laptop.'
      )
      return
    }

    const code = credentialMatch[1]
    const pairingCredential = credentialMatch[2]

    if (
      socketRef.current?.readyState === WebSocket.OPEN &&
      joinedRef.current &&
      roomCodeRef.current === code
    ) {
      updateStatus('waiting', 'Already connected to the laptop.')
      return
    }

    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }

    if (socketRef.current) {
      const oldSocket = socketRef.current
      socketRef.current = null

      oldSocket.onopen = null
      oldSocket.onmessage = null
      oldSocket.onerror = null
      oldSocket.onclose = null

      oldSocket.close()
    }

    closePeerConnection()

    if (roomCodeRef.current !== code) {
      viewerTokenRef.current = ''
    }

    try {
      viewerTokenRef.current =
        sessionStorage.getItem(viewerTokenStorageKey(code)) ||
        viewerTokenRef.current
    } catch (error) {
      console.error('[VIEWER] Unable to restore the approved session token:', error)
    }

    roomCodeRef.current = code
    pairingCredentialRef.current = pairingCredential
    shouldReconnectRef.current = true
    reconnectAttemptsRef.current = 0

    connectServer()
  }

  const connectToLaptopRef = useRef(connectToLaptop)
  useEffect(() => {
    connectToLaptopRef.current = connectToLaptop
  })

  // QR links carry a complete one-time credential. Start pairing automatically
  // after the page mounts so scanning the laptop code is a one-step action.
  useEffect(() => {
    if (!pairingCredentialInput) return
    const timer = window.setTimeout(() => connectToLaptopRef.current(), 0)
    return () => window.clearTimeout(timer)
  }, [pairingCredentialInput])

  const playVideo = async () => {
    updateStatus('streaming', 'Diagnostic: Play button was tapped.')
    console.log('[VIEWER] Play button clicked')

    const video = videoRef.current

    if (!video) return

    try {
      await video.play()
      setPlaybackBlocked(false)

      updateStatus(
        'streaming',
        'Screen mirroring is active.'
      )
    } catch (error) {
      console.error('Playback error:', error)
      setPlaybackBlocked(true)

      updateStatus(
        'streaming',
        'Unable to start video playback.'
      )
    }
  }

  useEffect(() => {
    const videoElement = videoRef.current

    return () => {
      shouldReconnectRef.current = false
      if (pendingTapRef.current) clearTimeout(pendingTapRef.current.timer)
      pendingTapRef.current = null
      touchPointersRef.current.clear()

      if (heartbeatTimerRef.current) {
        clearInterval(heartbeatTimerRef.current)
        heartbeatTimerRef.current = null
      }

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

      const pc = peerRef.current
      peerRef.current = null

      if (pc) {
        pc.ontrack = null
        pc.onicecandidate = null
        pc.onconnectionstatechange = null
        pc.oniceconnectionstatechange = null
        pc.onicegatheringstatechange = null
        pc.onsignalingstatechange = null
        pc.onicecandidateerror = null

        pc.close()
      }

      if (videoElement) {
        videoElement.pause()
        videoElement.srcObject = null
      }
    }
  }, [])

  const isConnecting =
    status === 'connecting' ||
    status === 'joining' ||
    status === 'reconnecting'


  return (
    <main
      ref={viewerShellRef}
      className={status === 'streaming'
        ? viewerFullscreen
          ? 'fixed inset-0 z-50 flex h-[100dvh] w-[100dvw] min-h-0 flex-col overflow-hidden bg-black p-0 text-white'
          : 'fixed inset-0 z-50 flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-slate-950 text-white'
        : 'flex min-h-screen items-center justify-center overscroll-y-contain bg-slate-950 p-4 text-white'}
    >
      <div className={status === 'streaming'
        ? viewerFullscreen
          ? 'flex h-full min-h-0 w-full flex-1 flex-col gap-0 p-0'
          : 'mx-auto flex h-full min-h-0 w-full max-w-none flex-1 flex-col gap-2 px-2 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] sm:gap-3 sm:px-4'
        : 'w-full max-w-3xl space-y-5'}>

        {status === 'streaming' ? (
          <header className={viewerFullscreen
            ? 'pointer-events-none absolute inset-x-0 top-[env(safe-area-inset-top)] z-20 flex justify-end p-2'
            : 'flex h-11 shrink-0 items-center justify-between gap-3 px-1'}>
            {!viewerFullscreen && <div className="flex min-w-0 items-center gap-2.5">
              <Monitor className="h-5 w-5 shrink-0 text-blue-400" />
              <span className="truncate text-sm font-semibold">Laptop screen</span>
              <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Connected
              </span>
            </div>}
            <button
              type="button"
              onClick={() => void toggleViewerFullscreen()}
              aria-label={viewerFullscreen ? 'Exit full screen' : 'Enter full screen'}
              title={viewerFullscreen ? 'Exit full screen' : 'Full screen'}
              className={`pointer-events-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${viewerFullscreen ? 'bg-black/45 text-white backdrop-blur-sm' : 'text-slate-300 hover:bg-slate-800 active:bg-slate-700'}`}
            >
              {viewerFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
            </button>
          </header>
        ) : (
          <header className="text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-500/10">
              <Monitor className="h-7 w-7 text-blue-400" />
            </div>
            <h1 className="text-2xl font-semibold">PocketDesk</h1>
            <p className="mt-2 text-sm text-slate-400">Connect to your Windows computer.</p>
          </header>
        )}

        {status !== 'waiting' && status !== 'streaming' && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-6">
          <label
            htmlFor="pairingCredential"
            className="mb-2 block text-sm font-medium text-slate-300"
          >
            One-time pairing credential
          </label>

          <input
            id="pairingCredential"
            type="text"
            autoComplete="off"
            spellCheck={false}
            maxLength={50}
            value={pairingCredentialInput}
            onChange={(event) => setPairingCredentialInput(event.target.value.trimStart())}
            placeholder="123456"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-4 text-center font-mono text-sm font-semibold tracking-wide text-white outline-none focus:border-blue-500"
          />

          <button
            type="button"
            onClick={connectToLaptop}
            disabled={isConnecting}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 font-medium transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isConnecting ? (
              <RefreshCw className="h-5 w-5 animate-spin" />
            ) : (
              <Wifi className="h-5 w-5" />
            )}

            {isConnecting ? 'Connecting...' : 'Connect to laptop'}
          </button>
          </section>
        )}

        <section className={status === 'streaming'
          ? viewerFullscreen
            ? 'flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-black'
            : 'order-1 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-800 bg-black'
          : 'overflow-hidden rounded-2xl border border-slate-800 bg-black'}>
          <div className={status === 'streaming'
            ? 'relative flex min-h-0 flex-1 items-center justify-center'
            : 'relative flex aspect-video items-center justify-center'}>

            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              onPointerMove={handlePointerMove}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              onLostPointerCapture={releasePointerButtons}
              tabIndex={0}
              onKeyDown={handleKeyDown}
              onKeyUp={handleKeyUp}
              onBlur={releaseKeys}
              onWheel={handleWheel}
              onContextMenu={(event) => event.preventDefault()}
              onDragStart={(event) => event.preventDefault()}
              style={{ touchAction: 'none', overscrollBehavior: 'contain', userSelect: 'none', WebkitUserSelect: 'none', cursor: 'default' }}
              className={
                videoReady
                  ? viewerFullscreen ? 'h-full w-full object-fill' : 'h-full w-full object-contain'
                  : 'hidden'
              }
            />

            {!videoReady && (
              <div className="flex flex-col items-center gap-3 px-6 text-center">
                <Monitor className="h-12 w-12 text-slate-700" />

                <p className="text-sm text-slate-500">
                  Your laptop screen will appear here.
                </p>
              </div>
            )}
          </div>

          <textarea
            ref={mobileKeyboardRef}
            aria-label="Phone keyboard input for the remote laptop"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            inputMode={remoteTextFieldFocused || mobileKeyboardOpen ? 'text' : 'none'}
            onCompositionStart={() => { mobileKeyboardComposingRef.current = true }}
            onCompositionEnd={(event) => {
              mobileKeyboardComposingRef.current = false
              const value = event.currentTarget.value
              const committedText = value.startsWith(mobileKeyboardValueRef.current)
                ? value.slice(mobileKeyboardValueRef.current.length)
                : value
              if (committedText) sendMobileText(committedText)
              mobileKeyboardValueRef.current = value
            }}
            onChange={(event) => {
              if (mobileKeyboardComposingRef.current) return
              const value = event.currentTarget.value
              const delta = insertedText(mobileKeyboardValueRef.current, value)
              if (delta) sendMobileText(delta)
              mobileKeyboardValueRef.current = value
            }}
            onKeyDown={(event) => {
              if (['Backspace', 'Enter', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
                event.preventDefault()
                if (event.repeat) return
                sendKey(event.key, true)
              }
            }}
            onKeyUp={(event) => {
              if (['Backspace', 'Enter', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
                event.preventDefault()
                sendKey(event.key, false)
              }
            }}
            onBlur={() => setMobileKeyboardOpen(false)}
            className="fixed bottom-0 left-0 h-px w-px resize-none overflow-hidden border-0 p-0 opacity-[0.01]"
            style={{ fontSize: '16px' }}
            tabIndex={0}
          />

          <button
            type="button"
            aria-pressed={mobileKeyboardOpen}
            title={mobileKeyboardOpen ? 'Hide phone keyboard' : 'Open phone keyboard'}
            aria-label={mobileKeyboardOpen ? 'Hide phone keyboard' : 'Open phone keyboard for the remote desktop'}
            onPointerDown={(event) => {
              // Keep focus on the input until click toggles it. Touch browsers
              // otherwise blur the input before the click handler can close it.
              event.preventDefault()
              event.stopPropagation()
            }}
            onClick={() => {
              const opening = !mobileKeyboardOpen
              setMobileKeyboardOpen(opening)
              if (opening) {
                window.setTimeout(() => mobileKeyboardRef.current?.focus({ preventScroll: true }), 0)
              } else {
                mobileKeyboardRef.current?.blur()
              }
            }}
            className="fixed bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] right-3 z-30 flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-black/65 text-white shadow-lg backdrop-blur active:bg-black/85"
          >
            <Keyboard className="h-5 w-5" />
          </button>

          {playbackBlocked && (
            <button
              type="button"
              onClick={playVideo}
              className="flex w-full items-center justify-center gap-2 bg-blue-600 px-4 py-3 text-sm font-medium"
            >
              <Play className="h-4 w-4" />
              Tap to play video
            </button>
          )}
        </section>

        <p className={status === 'streaming'
          ? viewerFullscreen ? 'hidden' : 'order-3 flex shrink-0 items-center justify-between gap-2 px-1 pb-1 text-[11px] text-slate-400 sm:text-xs'
          : 'text-center text-sm text-slate-400'} aria-live="polite">
          <span>{status === 'streaming' ? `${landscapeLockUnavailable ? 'Rotate to landscape · ' : ''}Tap to click · double tap for right-click · swipe to scroll · hold and drag to move` : remoteControlEnabled ? 'Touch control is enabled.' : 'Viewing only. Enable remote control on the Windows app to use touch.'}</span>
          {status === 'streaming' && <span className={remoteControlEnabled ? 'shrink-0 text-emerald-300' : 'shrink-0 text-amber-300'}>{remoteControlEnabled ? remoteTextFieldFocused ? 'Keyboard ready' : 'Touch enabled' : 'View only'}</span>}
        </p>

        <section className={`flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 ${status === 'streaming' ? 'hidden' : ''}`}>
          {status === 'error' ? (
            <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
          ) : (
            <Wifi className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />
          )}

          <div className="min-w-0">
            <p className="text-sm font-medium">
              {status === 'streaming'
                ? 'Screen connected'
                : status === 'error'
                  ? 'Connection issue'
                  : 'Connection status'}
            </p>

            <p className="mt-1 break-words text-sm text-slate-400">
              {message}
            </p>
          </div>
        </section>

        <details className={`rounded-xl border border-yellow-700/30 bg-yellow-500/5 p-3 ${status === 'streaming' ? 'hidden' : ''}`}>
          <summary className="cursor-pointer text-xs font-semibold text-yellow-400">WebRTC diagnostics</summary>
          <p className="mb-1 text-xs font-semibold text-yellow-400">
            Connection details
          </p>

          <p className="break-words text-xs text-yellow-300">
            {webrtcDiagnostics}
          </p>

          <p className="mt-2 text-xs text-slate-500">
            Open the browser console for additional ICE and signaling logs.
          </p>
        </details>

        <p className={`text-center text-xs text-slate-600 ${status === 'streaming' ? 'hidden' : ''}`}>
          Keep your phone and laptop connected to the same trusted network.
        </p>
      </div>
    </main>
  )
}

export default ViewerPage
