
import { useState } from 'react'

import AppLayout from './components/layout/AppLayout'
import HomePage from './features/dashboard/HomePage'
import DevicesPage from './features/devices/DevicesPage'
import ViewerPage from './features/screen-streaming/ViewerPage'
import { HostSessionProvider } from './features/devices/HostSessionProvider'
import SettingsPage from './features/settings/SettingsPage'
import { HostSettingsProvider } from './features/settings/HostSettingsProvider'
import NetworkPage from './features/network/NetworkPage'
import SecurityPage from './features/security/SecurityPage'

type Page =
  | 'home'
  | 'devices'
  | 'network'
  | 'security'
  | 'settings'

const pageTitles: Record<Page, string> = {
  home: 'Home',
  devices: 'Devices',
  network: 'Network',
  security: 'Security',
  settings: 'Settings',
}

function DesktopApp() {
  const [activePage, setActivePage] = useState<Page>('home')

  function renderPage() {
    switch (activePage) {
      case 'home':
        return null

      case 'devices':
        return <DevicesPage />

      case 'settings':
        return <SettingsPage />

      case 'network':
        return <NetworkPage />


      case 'security':
        return <SecurityPage />

      default:
        return (
          <div className="mx-auto max-w-6xl space-y-3 p-8">
            <h1 className="text-2xl font-semibold">
              {pageTitles[activePage]}
            </h1>

            <p className="text-sm text-slate-400">
              This section will be implemented in a later step.
            </p>
          </div>
        )
    }
  }

  return (
    <HostSettingsProvider>
    <HostSessionProvider>
    <AppLayout
      activePage={activePage}
      onNavigate={setActivePage}
    >
      <div className={activePage === 'home' ? 'block' : 'hidden'}>
        <HomePage />
      </div>
      {renderPage()}
    </AppLayout>
    </HostSessionProvider>
    </HostSettingsProvider>
  )
}

function App() {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/'
  if (pathname === '/react-viewer' || pathname === '/viewer') {
    return <ViewerPage />
  }

  return <DesktopApp />
}

export default App
