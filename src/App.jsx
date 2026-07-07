import { useState, useEffect } from 'react'
import BiometricKiosk from './components/BiometricKiosk'
import Dashboard from './components/Dashboard'
import { initializeDb } from './db/mockDb'

function App() {
  const [view, setView] = useState('kiosk'); // Default view is the Biometric Tablet Kiosk

  useEffect(() => {
    // Hydrate local storage mock DB
    initializeDb();
  }, []);

  return (
    <div className="app-shell" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', paddingTop: 'env(safe-area-inset-top)' }}>
      
      <div className="ambient-orb ambient-orb-one"></div>
      <div className="ambient-orb ambient-orb-two"></div>
      <div className="ambient-orb ambient-orb-three"></div>

      <main className="app-main" style={{ flexGrow: 1, zIndex: 1, paddingBottom: '3rem', position: 'relative' }}>
        {view === 'kiosk' ? (
          <BiometricKiosk onViewDashboard={() => setView('dashboard')} />
        ) : (
          <Dashboard onViewKiosk={() => setView('kiosk')} />
        )}
      </main>

      {/* Footer Branding info */}
      <footer className="footer-branding">
        WHITE HAT ATTENDANCE MANAGEMENT SUITE v2.0 • SURYA ENTERPRISES RETAILS • DESIGNED IN GUDIVADA
      </footer>
    </div>
  )
}

export default App
