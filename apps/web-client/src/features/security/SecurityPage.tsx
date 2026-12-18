import { useCallback, useEffect, useState } from 'react'
import { Activity, CircleAlert, LockKeyhole, RefreshCw, ShieldCheck, ShieldX, UserCheck } from 'lucide-react'
import { useHostSession } from '../devices/useHostSession'
import { backendUrl } from '../../services/runtime-endpoints'

type SecurityNetwork = {
  status: 'ready' | 'pending' | 'error'
  trusted?: boolean
  mobileAccessEnabled?: boolean
  transport?: { networkProtocol: 'http:' | 'https:'; tlsRequired: boolean }
  message?: string
}

async function requestSecurityNetwork(): Promise<SecurityNetwork> {
  const response = await fetch(backendUrl('/api/network'), { cache: 'no-store' })
  const data = await response.json() as SecurityNetwork
  if (!response.ok) return { ...data, status: data.status === 'pending' ? 'pending' : 'error' }
  return data
}

function SecurityPage() {
  const { snapshot, revokeViewer } = useHostSession()
  const [network, setNetwork] = useState<SecurityNetwork>({ status: 'pending' })
  const [refreshing, setRefreshing] = useState(false)
  const [checkedAt, setCheckedAt] = useState<number | null>(null)
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    try {
      setNetwork(await requestSecurityNetwork())
    } catch {
      setNetwork({ status: 'error', message: 'Could not read Host network security status.' })
    } finally {
      setCheckedAt(Date.now())
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    requestSecurityNetwork()
      .then((data) => { if (active) setNetwork(data) })
      .catch(() => { if (active) setNetwork({ status: 'error', message: 'Could not read Host network security status.' }) })
      .finally(() => { if (active) setCheckedAt(Date.now()) })
    return () => { active = false }
  }, [])

  const secureTransport = network.transport?.networkProtocol === 'https:'
  const handleRevoke = () => {
    const sent = revokeViewer()
    setNotice(sent
      ? 'Revocation request sent. The approved session will close when the Host confirms it.'
      : 'Revocation could not be sent. Check the Host pairing connection and try again.')
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Security</h1>
          <p className="mt-2 text-sm text-slate-400">Current access and transport protections for this Host session.</p>
        </div>
        <div className="flex items-center gap-3">
          {checkedAt && <span className="text-xs text-slate-500">Checked {new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(checkedAt)}</span>}
          <button type="button" onClick={() => { setRefreshing(true); void refresh() }} disabled={refreshing} className="flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm text-white hover:bg-slate-800 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </header>

      <section className="grid gap-4 md:grid-cols-2">
        <article className="rounded-2xl border border-slate-800 bg-slate-950 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            {network.trusted ? <ShieldCheck className="h-5 w-5 text-emerald-400" /> : <ShieldX className="h-5 w-5 text-amber-400" />}
            <h2 className="font-semibold">Network trust</h2>
          </div>
          <p className="mt-4 text-lg font-medium">{network.status === 'ready' ? network.trusted ? 'Trusted network' : 'Network not trusted' : network.status === 'pending' ? 'Checking network…' : 'Status unavailable'}</p>
          <p className="mt-1 text-sm leading-relaxed text-slate-400">{network.status === 'ready' ? network.trusted ? 'The Host trust gate allows mobile access on this network.' : 'The Host trust gate blocks new mobile access on this network.' : network.message || 'Network status is not available.'}</p>
        </article>

        <article className="rounded-2xl border border-slate-800 bg-slate-950 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <LockKeyhole className={`h-5 w-5 ${secureTransport ? 'text-emerald-400' : 'text-amber-400'}`} />
            <h2 className="font-semibold">Connection encryption</h2>
          </div>
          <p className="mt-4 text-lg font-medium">{network.transport ? secureTransport ? 'HTTPS / WSS' : 'HTTP / WS' : 'Not reported'}</p>
          <p className="mt-1 text-sm leading-relaxed text-slate-400">{network.transport ? secureTransport ? 'Network signaling uses TLS encryption.' : 'Network signaling is unencrypted. Keep access on a trusted local network.' : 'Transport configuration has not been reported by the Host.'}</p>
        </article>

        <article className="rounded-2xl border border-slate-800 bg-slate-950 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <UserCheck className="h-5 w-5 text-blue-400" />
            <h2 className="font-semibold">Viewer approval</h2>
          </div>
          <p className="mt-4 text-lg font-medium">{snapshot.approvalPending ? 'Approval request pending' : snapshot.viewerAuthorized ? 'Viewer approved' : 'No Viewer approved'}</p>
          <p className="mt-1 text-sm leading-relaxed text-slate-400">{snapshot.approvalPending ? 'Review the request on Home before granting access.' : snapshot.viewerAuthorized ? snapshot.viewerConnected ? 'The approved Viewer is connected.' : 'The approved Viewer can reconnect with its credential.' : 'Each new Viewer must be approved on Home.'}</p>
          {snapshot.viewerAuthorized && (
            <div className="mt-4 border-t border-slate-800 pt-4">
              <button type="button" onClick={handleRevoke} disabled={snapshot.revokingViewer} className="rounded-lg border border-red-500/50 px-4 py-2 text-sm font-medium text-red-300 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50">
                {snapshot.revokingViewer ? 'Revoking access…' : 'Revoke Viewer access'}
              </button>
              {notice && <p role="status" className="mt-3 text-xs leading-relaxed text-slate-400">{notice}</p>}
            </div>
          )}
        </article>

        <article className="rounded-2xl border border-slate-800 bg-slate-950 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <Activity className="h-5 w-5 text-purple-400" />
            <h2 className="font-semibold">Session controls</h2>
          </div>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-slate-500">Pairing service</dt><dd className="text-right text-white">{snapshot.pairingServiceConnected ? 'Connected' : 'Disconnected'}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-slate-500">Mobile access listener</dt><dd className="text-right text-white">{network.mobileAccessEnabled ? 'Enabled' : network.status === 'ready' ? 'Disabled' : 'Unknown'}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-slate-500">Screen stream</dt><dd className="text-right text-white">{snapshot.streaming ? 'Active' : 'Inactive'}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-slate-500">Remote pointer</dt><dd className="text-right text-white">{snapshot.remoteControlEnabled ? 'Enabled' : 'Disabled'}</dd></div>
          </dl>
        </article>
      </section>

      {!secureTransport && network.status === 'ready' && network.mobileAccessEnabled && (
        <p className="flex items-start gap-3 rounded-xl border border-amber-800/50 bg-amber-500/5 p-4 text-sm leading-relaxed text-amber-200">
          <CircleAlert className="mt-0.5 h-5 w-5 shrink-0" /> HTTP/WS is not encrypted in transit. Do not expose this configuration to the public internet.
        </p>
      )}
    </div>
  )
}

export default SecurityPage
