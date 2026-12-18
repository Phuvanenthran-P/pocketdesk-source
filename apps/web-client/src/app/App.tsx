import React from 'react'; import { DesktopPage } from '../pages/desktop/DesktopPage'; import { MobilePage } from '../pages/mobile/MobilePage';
export function App() { const mobile = typeof window !== 'undefined' && window.location.pathname.startsWith('/mobile'); return mobile ? <MobilePage /> : <DesktopPage />; }
