import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, CircleAlert, LockKeyhole, RefreshCw, Router, ShieldAlert, Wifi } from 'lucide-react'
import { backendUrl } from '../../services/runtime-endpoints'

type NetworkStatus = {
  status: 'ready' | 'pending' | 'error'
  publicBaseUrl?: string | null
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

async function requestNetworkStatus(): Promise<NetworkStatus> {
  const response = await fetch(backendUrl('/api/network'), { cache: 'no-store' })
  const data = await response.json() as NetworkStatus
  if (!response.ok) {
    return { ...data, status: data.status === 'pending' ? 'pending' : 'error' }
  }
  return data
}

function NetworkPage() {
  const [network, setNetwork] = useState<NetworkStatus>({
    status: 'pending',
    message: 'Checking network status…',
  })
  const [refreshing, setRefreshing] = useState(false)
  const [checkedAt, setCheckedAt] = useState<number | null>(null)

  const refreshNetwork = useCallback(async () => {
    try {
      setNetwork(await requestNetworkStatus())
    } catch {
      setNetwork({ status: 'error', message: 'Unable to contact the local network service.' })
    } finally {
      setCheckedAt(Date.now())
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    requestNetworkStatus()
      .then((data) => { if (active) setNetwork(data) })
      .catch(() => { if (active) setNetwork({ status: 'error', message: 'Unable to contact the local network service.' }) })
      .finally(() => { if (active) setCheckedAt(Date.now()) })
    return () => { active = false }
  }, [])

  const ready = network.status === 'ready'
  const secure = network.transport?.networkProtocol === 'https:'

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Network</h1>
          <p className="mt-2 text-sm text-slate-400">Connection details used by the Host to reach your phone.</p>
        </div>
        <div className="flex items-center gap-3">
          {checkedAt && <span className="text-xs text-slate-500">Checked {new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(checkedAt)}</span>}
          <button
            type="button"
            onClick={() => {
              setRefreshing(true)
              void refreshNetwork()
            }}
            disabled={refreshing}
            className="flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </header>

      <section className={`flex items-start gap-4 rounded-2xl border p-5 ${ready && network.mobileAccessEnabled && network.trusted ? 'border-emerald-800/60 bg-emerald-500/5' : 'border-amber-800/60 bg-amber-500/5'}`} aria-live="polite">
        {ready && network.mobileAccessEnabled && network.trusted
          ? <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" />
          : <CircleAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-400" />}
        <div>
          <h2 className="font-semibold">
            {ready ? network.mobileAccessEnabled ? 'Mobile access is available' : 'Mobile access is disabled' : network.status === 'pending' ? 'Network check is in progress' : 'Network status unavailable'}
          </h2>
          <p className="mt-1 text-sm text-slate-300">
            {ready
              ? network.trusted
                ? 'This network is trusted by the Host.'
                : 'This network is not trusted, so mobile access is blocked.'
              : network.message || 'Check the Host service and refresh this page.'}
          </p>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <article className="rounded-2xl border border-slate-800 bg-slate-950 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <Wifi className="h-5 w-5 text-blue-400" />
            <h2 className="font-semibold">Connected network</h2>
          </div>
          {ready && network.network ? (
            <dl className="mt-5 space-y-4 text-sm">
              <div><dt className="text-slate-500">Wi-Fi network</dt><dd className="mt-1 break-words text-white">{network.network.ssid || 'Name not reported'}</dd></div>
              <div><dt className="text-slate-500">Adapter</dt><dd className="mt-1 break-words text-white">{network.network.adapter}</dd></div>
              <div><dt className="text-slate-500">IPv4 address</dt><dd className="mt-1 font-mono text-white">{network.network.ipAddress}</dd></div>
              <div><dt className="text-slate-500">Subnet</dt><dd className="mt-1 font-mono text-white">{network.network.subnet}</dd></div>
            </dl>
          ) : <p className="mt-5 text-sm text-slate-500">Network details will appear when detection completes.</p>}
        </article>

        <article className="rounded-2xl border border-slate-800 bg-slate-950 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <Router className="h-5 w-5 text-purple-400" />
            <h2 className="font-semibold">Host transport</h2>
          </div>
          {ready && network.transport ? (
            <dl className="mt-5 space-y-4 text-sm">
              <div><dt className="text-slate-500">Phone connection</dt><dd className="mt-1 flex items-center gap-2 text-white">{secure ? <LockKeyhole className="h-4 w-4 text-emerald-400" /> : <ShieldAlert className="h-4 w-4 text-amber-400" />}{network.transport.networkProtocol.toUpperCase()} {secure ? 'encrypted' : 'unencrypted'}</dd></div>
              <div><dt className="text-slate-500">Local Host page</dt><dd className="mt-1 text-white">{network.transport.localProtocol.toUpperCase()}</dd></div>
              <div><dt className="text-slate-500">Mobile access</dt><dd className="mt-1 text-white">{network.mobileAccessEnabled ? 'Listening' : 'Not listening'}</dd></div>
              <div><dt className="text-slate-500">Network trust</dt><dd className="mt-1 text-white">{network.trusted ? 'Trusted' : 'Not trusted'}</dd></div>
            </dl>
          ) : <p className="mt-5 text-sm text-slate-500">Transport details are unavailable until the network check succeeds.</p>}
        </article>
      </section>

      {!secure && ready && network.mobileAccessEnabled && (
        <p className="rounded-xl border border-amber-800/50 bg-amber-500/5 p-4 text-sm leading-relaxed text-amber-200">
          The phone connection currently uses HTTP/WS without transport encryption. Use this only on a trusted local network; do not expose this configuration to the internet.
        </p>
      )}
    </div>
  )
}

export default NetworkPage
