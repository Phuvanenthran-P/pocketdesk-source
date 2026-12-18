import { Monitor, Volume2 } from 'lucide-react'
import { useHostSettings } from './useHostSettings'

function SettingsPage() {
  const { settings, updateSettings } = useHostSettings()

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-2 text-sm text-slate-400">Choose the capture quality and audio request for new screen shares.</p>
      </header>

      <section className="space-y-5 rounded-2xl border border-slate-800 bg-slate-950 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <Monitor className="mt-0.5 h-5 w-5 text-blue-400" />
          <div>
            <h2 className="font-semibold">Screen share quality</h2>
            <p className="mt-1 text-sm text-slate-400">Maximum capture size and frame rate. Actual capture may be lower depending on the display and network.</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            aria-pressed={settings.streamQuality === '720p'}
            onClick={() => updateSettings({ streamQuality: '720p' })}
            className={`rounded-xl border p-4 text-left transition-colors ${settings.streamQuality === '720p' ? 'border-blue-500 bg-blue-500/10' : 'border-slate-700 hover:bg-slate-900'}`}
          >
            <span className="block font-medium">Balanced</span>
            <span className="mt-1 block text-sm text-slate-400">Up to 720p · 20 fps</span>
          </button>
          <button
            type="button"
            aria-pressed={settings.streamQuality === '1080p'}
            onClick={() => updateSettings({ streamQuality: '1080p' })}
            className={`rounded-xl border p-4 text-left transition-colors ${settings.streamQuality === '1080p' ? 'border-blue-500 bg-blue-500/10' : 'border-slate-700 hover:bg-slate-900'}`}
          >
            <span className="block font-medium">Higher detail</span>
            <span className="mt-1 block text-sm text-slate-400">Up to 1080p · 30 fps</span>
          </button>
        </div>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <Volume2 className="mt-0.5 h-5 w-5 text-purple-400" />
          <div>
            <h2 className="font-semibold">Request system audio</h2>
            <p className="mt-1 max-w-xl text-sm text-slate-400">Ask Windows to include desktop audio when starting a new screen share. Windows and the selected capture source determine whether an audio track is available.</p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.includeSystemAudio}
          aria-label="Request system audio"
          onClick={() => updateSettings({ includeSystemAudio: !settings.includeSystemAudio })}
          className={`relative h-7 w-12 rounded-full transition-colors ${settings.includeSystemAudio ? 'bg-blue-600' : 'bg-slate-700'}`}
        >
          <span className={`absolute left-0 top-1 h-5 w-5 rounded-full bg-white transition-transform ${settings.includeSystemAudio ? 'translate-x-7' : 'translate-x-0'}`} />
        </button>
      </section>

      <p className="text-xs text-slate-500">Settings are saved in this browser profile and apply the next time you start sharing.</p>
    </div>
  )
}

export default SettingsPage
