import { useEffect, useRef, useState } from 'react'
import { DesktopViewport } from '../../features/remote-desktop/DesktopViewport'
import { RemoteToolbar } from '../../features/remote-desktop/RemoteToolbar'
import { createPeerConnection } from '../../services/webrtc/peer-connection'
import { InputClient } from '../../services/input/input-client'
import { mapPoint } from '../../services/input/input-mapper'

export function RemoteDesktopPage() {
  const video = useRef<HTMLVideoElement>(null)
  const input = useRef<InputClient | null>(null)
  const [status, setStatus] = useState('Connecting…')

  useEffect(() => {
    const socket = new WebSocket(`ws://${location.hostname}:8787/ws`)
    input.current = new InputClient(socket)
    const peer = createPeerConnection((event) => {
      const stream = event.streams[0]
      if (video.current && stream) video.current.srcObject = stream
      setStatus('Streaming')
    }, (candidate) => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ version: 1, type: 'webrtc.ice', sessionId: sessionStorage.getItem('sessionId'), payload: { candidate } }))
      }
    })
    socket.onopen = () => setStatus('Connected; waiting for host')
    socket.onerror = () => setStatus('Connection failed')
    return () => {
      if (socket.readyState === WebSocket.OPEN) input.current?.send('key.up', { key: 'Control' })
      input.current = null
      peer.close()
      socket.close()
    }
  }, [])

  const point = (event: React.PointerEvent<HTMLVideoElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return mapPoint(event.clientX, event.clientY, { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, 1920, 1080)
  }

  return <main><p>{status}</p><DesktopViewport ref={video} onPointerMove={(event) => { const mapped = point(event); input.current?.send('pointer.move', mapped) }} onPointerDown={(event) => { event.preventDefault(); const mapped = point(event); input.current?.send('pointer.move', mapped); input.current?.send('pointer.down', { button: event.button === 2 ? 'right' : 'left' }) }} onPointerUp={(event) => input.current?.send('pointer.up', { button: event.button === 2 ? 'right' : 'left' })} onContextMenu={(event) => event.preventDefault()} onWheel={(event) => input.current?.send('mouse.wheel', { delta: Math.round(event.deltaY) })} onKeyDown={(event) => { event.preventDefault(); input.current?.send('key.down', { key: event.key }) }} /><RemoteToolbar /></main>
}
