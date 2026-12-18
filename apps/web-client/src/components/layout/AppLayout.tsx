
import { useEffect, useRef, useState, type ReactNode } from 'react'
import Sidebar from './Sidebar'
import { Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'

type Page =
  | 'home'
  | 'devices'
  | 'network'
  | 'security'
  | 'settings'

interface AppLayoutProps {
  activePage: Page
  onNavigate: (page: Page) => void
  children: ReactNode
}

function AppLayout({
  activePage,
  onNavigate,
  children,
}: AppLayoutProps) {
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false)
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const navigationWasOpenRef = useRef(false)
  const pageLabels: Record<Page, string> = {
    home: 'Home', devices: 'Devices', network: 'Network', security: 'Security', settings: 'Settings',
  }

  useEffect(() => {
    if (!mobileNavigationOpen) {
      if (navigationWasOpenRef.current) menuButtonRef.current?.focus()
      navigationWasOpenRef.current = false
      return
    }
    navigationWasOpenRef.current = true
    document.querySelector<HTMLButtonElement>('#mobile-navigation button')?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileNavigationOpen(false)
      } else if (event.key === 'Tab') {
        const dialog = document.getElementById('mobile-navigation-dialog')
        const focusable = dialog?.querySelectorAll<HTMLElement>('button:not([disabled])')
        if (!focusable?.length) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileNavigationOpen])

  return (
    <div className="flex h-screen w-full min-w-0 overflow-hidden bg-slate-950">
      <div className="hidden h-full md:block">
        <Sidebar activePage={activePage} onNavigate={onNavigate} collapsed={desktopSidebarCollapsed} />
      </div>

      {mobileNavigationOpen && (
        <div id="mobile-navigation-dialog" className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
          <button type="button" className="absolute inset-0 bg-black/60" aria-label="Close navigation menu" onClick={() => setMobileNavigationOpen(false)} />
          <div className="relative h-full w-72 shadow-2xl">
            <Sidebar activePage={activePage} onNavigate={onNavigate} mobileDrawer onClose={() => setMobileNavigationOpen(false)} />
            <button type="button" onClick={() => setMobileNavigationOpen(false)} className="absolute right-3 top-4 rounded-md p-2 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Close navigation menu">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      <main className="flex min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto bg-slate-900 text-white">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-slate-800 bg-slate-950/95 px-3 backdrop-blur sm:px-4">
          <button ref={menuButtonRef} type="button" onClick={() => setMobileNavigationOpen(true)} className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white md:hidden" aria-label="Open navigation menu" aria-expanded={mobileNavigationOpen} aria-controls="mobile-navigation">
            <Menu className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => setDesktopSidebarCollapsed((collapsed) => !collapsed)} className="hidden rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white md:inline-flex" aria-label={desktopSidebarCollapsed ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'} aria-pressed={desktopSidebarCollapsed}>
            {desktopSidebarCollapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>
          <span className="font-medium">{pageLabels[activePage]}</span>
        </header>
        <div className="min-h-0 flex-1">{children}</div>
      </main>
    </div>
  )
}

export default AppLayout
