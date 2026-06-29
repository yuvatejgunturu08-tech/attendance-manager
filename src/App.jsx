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
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative' }}>
      
      {/* Upper ambient glow to make the interface pop */}
      <div style={{
        position: 'absolute',
        top: 0,
        left: '50%',
        transform: 'translateX(-50%)',
        width: '60%',
        height: '300px',
        background: 'radial-gradient(ellipse at top, rgba(20, 184, 166, 0.15) 0%, rgba(14, 165, 233, 0.03) 50%, transparent 80%)',
        zIndex: 0,
        pointerEvents: 'none'
      }}></div>

      <main style={{ flexGrow: 1, zIndex: 1, paddingBottom: '3rem', position: 'relative' }}>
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
