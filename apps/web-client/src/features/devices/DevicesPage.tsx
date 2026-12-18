import { useEffect, useState } from 'react'
import { RefreshCw, ShieldCheck, Smartphone, Wifi, Monitor } from 'lucide-react'
import { useHostSession } from './useHostSession'

function formatCheckedAt(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' })
    .format(new Date(timestamp))
}

function DevicesPage() {
  const { snapshot, refreshSnapshot } = useHostSession()
  const [androidStatus, setAndroidStatus] = useState<{ available?: boolean; error?: string; scrcpyAvailable?: boolean; scrcpyRunning?: boolean; devices?: { serial: string; state: string }[] } | null>(null)
  const [scrcpyState, setScrcpyState] = useState('stopped')
  const checkAndroid = async () => setAndroidStatus(await window.laptopMirror?.android.status() ?? { error: 'Open this page in the Electron desktop app.' })
  const startAndroid = async (serial: string) => { try { await window.laptopMirror?.android.start(serial); setScrcpyState('running') } catch (error) { setScrcpyState(error instanceof Error ? error.message : 'Unable to start Android control') } }
  const stopAndroid = async () => { await window.laptopMirror?.android.stop(); setScrcpyState('stopped') }
  useEffect(() => { const timer = window.setInterval(async () => { const status = await window.laptopMirror?.android.status(); if (status) { setAndroidStatus(status); setScrcpyState(status.scrcpyRunning ? 'running' : 'stopped') } }, 2000); return () => window.clearInterval(timer) }, [])
  const onlineCount = snapshot.viewerConnected ? 1 : 0
  const pairedCount = snapshot.viewerAuthorized ? 1 : 0

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 p-4 sm:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Devices</h1>
          <p className="mt-2 text-sm text-slate-400">
            Current Viewer connection and approved session status.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500">Checked {formatCheckedAt(snapshot.lastUpdatedAt)}</span>
          <button
            type="button"
            onClick={refreshSnapshot}
            className="flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm text-white transition-colors hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        </div>
      </header>

      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <Smartphone className="h-5 w-5 text-emerald-400" />
          <h2 className="font-semibold">Connected devices</h2>
          <span className="rounded-full bg-emerald-500/10 px-2 py-1 text-xs text-emerald-400">
            {onlineCount} online
          </span>
        </div>
        {snapshot.viewerConnected ? (
          <article className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-800/60 bg-slate-950 p-5">
            <div className="flex items-center gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10">
                <Monitor className="h-5 w-5 text-emerald-400" />
              </div>
              <div>
                <h3 className="font-medium">Approved Viewer</h3>
                <p className="mt-1 text-sm text-slate-400">
                  {snapshot.streaming ? 'Screen stream active' : 'Connected; screen stream is not active'}
                </p>
              </div>
            </div>
            <span className="rounded-full bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
              {snapshot.remoteControlEnabled ? 'Pointer control enabled' : 'Pointer control off'}
            </span>
          </article>
        ) : (
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-8 text-center">
            <Monitor className="mx-auto h-9 w-9 text-slate-600" />
            <p className="mt-3 font-medium">No Viewer connected</p>
            <p className="mt-1 text-sm text-slate-500">
              When an approved Viewer joins this Host session, it will appear here.
            </p>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-3"><Smartphone className="h-5 w-5 text-blue-400" /><h2 className="font-semibold">Android USB control</h2></div>
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-5">
          <button type="button" onClick={checkAndroid} className="flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm text-white hover:bg-slate-800"><RefreshCw className="h-4 w-4" /> Check ADB devices</button>
          <p className="mt-3 text-sm text-slate-400">{androidStatus ? androidStatus.available ? `${androidStatus.devices?.length ?? 0} device(s) detected${androidStatus.devices?.length ? ` · ${androidStatus.devices.map(device => `${device.serial} (${device.state})`).join(', ')}` : ''}` : androidStatus.error : 'Use the Windows Host app to detect an authorized phone and start scrcpy.'}</p>
          <div className="mt-4 flex flex-wrap gap-3"><button type="button" disabled={!androidStatus?.devices?.some(device => device.state === 'device') || scrcpyState === 'running'} onClick={()=>{const device=androidStatus?.devices?.find(item=>item.state==='device');if(device)void startAndroid(device.serial)}} className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50">Start Android control</button><button type="button" disabled={scrcpyState !== 'running'} onClick={()=>void stopAndroid()} className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-white disabled:opacity-50">Stop Android control</button></div>
          <p className="mt-2 text-xs text-slate-500">scrcpy: {androidStatus?.scrcpyAvailable === false ? 'not installed' : scrcpyState}</p>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-5 w-5 text-blue-400" />
          <h2 className="font-semibold">Approved Viewer session</h2>
          <span className="rounded-full bg-slate-800 px-2 py-1 text-xs text-slate-300">
            {pairedCount} approved
          </span>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-5">
          {snapshot.viewerAuthorized ? (
            <>
              <p className="font-medium">One Viewer credential is approved for this Host session.</p>
              <p className="mt-1 text-sm text-slate-400">
                {snapshot.viewerConnected ? 'The Viewer is currently online.' : 'The Viewer is offline and may reconnect with its approved credential.'}
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-400">
              No Viewer is currently approved. Approve a pairing request from Home to grant access.
            </p>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-3">
          <Wifi className="h-5 w-5 text-purple-400" />
          <h2 className="font-semibold">Network discovery</h2>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-5">
          <p className="font-medium">Automatic device discovery is not configured.</p>
          <p className="mt-1 text-sm text-slate-400">
            Pair Viewers using the temporary credential on Home. This page reflects this Host session and does not scan your network.
          </p>
        </div>
      </section>
    </div>
  )
}

export default DevicesPage
