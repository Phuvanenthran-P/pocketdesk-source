
import {
  House,
  Smartphone,
  Wifi,
  ShieldCheck,
  Settings,
} from 'lucide-react'
import { useHostSession } from '../../features/devices/useHostSession'

type Page =
  | 'home'
  | 'devices'
  | 'network'
  | 'security'
  | 'settings'

interface SidebarProps {
  activePage: Page
  onNavigate: (page: Page) => void
  mobileDrawer?: boolean
  collapsed?: boolean
  onClose?: () => void
}

const navigationItems = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'devices', label: 'Devices', icon: Smartphone },
  { id: 'network', label: 'Network', icon: Wifi },
  { id: 'security', label: 'Security', icon: ShieldCheck },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const

function Sidebar({ activePage, onNavigate, mobileDrawer = false, collapsed = false, onClose }: SidebarProps) {
  const compact = collapsed && !mobileDrawer
  const { snapshot } = useHostSession()
  const hostStatus = snapshot.streaming
    ? { label: 'Streaming', color: 'bg-emerald-400', textColor: 'text-emerald-300' }
    : snapshot.viewerConnected
      ? { label: 'Viewer connected', color: 'bg-blue-400', textColor: 'text-blue-300' }
      : snapshot.approvalPending
        ? { label: 'Approval needed', color: 'bg-amber-400', textColor: 'text-amber-300' }
        : snapshot.pairingServiceConnected
          ? { label: 'Waiting for Viewer', color: 'bg-amber-400', textColor: 'text-amber-300' }
          : snapshot.sessionActive
            ? { label: 'Reconnecting', color: 'bg-amber-400', textColor: 'text-amber-300' }
            : { label: 'Host offline', color: 'bg-slate-500', textColor: 'text-slate-400' }

  return (
    <aside className={`flex h-full shrink-0 flex-col border-r border-slate-800 bg-slate-950 text-white ${mobileDrawer ? 'w-72' : compact ? 'w-16' : 'w-16 md:w-60'}`}>
      {/* Application header */}
      <div className={`flex h-16 items-center justify-center gap-3 border-b border-slate-800 ${mobileDrawer ? 'justify-start px-5' : compact ? 'px-0' : 'px-0 md:justify-start md:px-5'}`}>
        <img src="./favicon.svg" alt="" className="h-7 w-7 shrink-0" />

          <span className={`${mobileDrawer ? '' : compact ? 'hidden' : 'hidden md:inline'} font-semibold tracking-tight`}>
          PocketDesk
        </span>
      </div>

      {/* Navigation */}
        <nav id={mobileDrawer ? 'mobile-navigation' : undefined} aria-label="Main navigation" className="flex-1 space-y-1 p-2 md:p-3">
        {navigationItems.map((item) => {
          const Icon = item.icon
          const isActive = activePage === item.id

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => { onNavigate(item.id); onClose?.() }}
              title={item.label}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-lg py-3 text-sm transition-colors ${mobileDrawer ? 'justify-start px-3' : compact ? 'justify-center px-0 py-3' : 'justify-center px-0 md:justify-start md:px-3 md:py-2.5'} ${
                isActive
                  ? 'bg-blue-500/15 text-blue-400'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />

              <span className={mobileDrawer ? '' : compact ? 'hidden' : 'hidden md:inline'}>
                {item.label}
              </span>
            </button>
          )
        })}
      </nav>

      {/* Application status */}
      <div className="border-t border-slate-800 p-3 md:p-4">
        {mobileDrawer ? (
          <div className={`flex items-center gap-2 text-xs ${hostStatus.textColor}`} role="status" aria-live="polite">
            <span className={`h-2 w-2 rounded-full ${hostStatus.color}`} />{hostStatus.label}
          </div>
        ) : (
          <div className={`hidden items-center gap-2 text-xs md:flex ${compact ? 'justify-center' : ''} ${hostStatus.textColor}`} role="status" aria-live="polite" title={hostStatus.label}>
            <span className={`h-2 w-2 rounded-full ${hostStatus.color}`} />
            {!compact && hostStatus.label}
          </div>
        )}

        <div
          className={`flex justify-center ${mobileDrawer ? 'hidden' : 'md:hidden'}`}
          title={hostStatus.label}
          aria-label={`Host status: ${hostStatus.label}`}
          role="status"
          aria-live="polite"
        >
          <span className={`h-2 w-2 rounded-full ${hostStatus.color}`} />
        </div>
      </div>
    </aside>
  )
}

export default Sidebar
