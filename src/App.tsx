import { useEffect, useState } from 'react'
import { BlundersPanel } from './components/BlundersPanel'
import { InstallBanner } from './components/InstallBanner'
import { EndgamesPanel } from './components/EndgamesPanel'
import { OpeningsPanel } from './components/OpeningsPanel'
import { ScanPanel } from './components/ScanPanel'
import { SettingsPanel } from './components/SettingsPanel'
import { initApp } from './state/actions'
import { useAppState } from './state/store'

type Tab = 'scan' | 'blunders' | 'endgames' | 'openings' | 'settings'

const TABS: { id: Tab; label: string }[] = [
  { id: 'scan', label: 'Scan' },
  { id: 'blunders', label: 'Blunders' },
  { id: 'openings', label: 'Openings' },
  { id: 'endgames', label: 'Endgames' },
  { id: 'settings', label: 'Settings' },
]

export default function App() {
  const state = useAppState()
  const [tab, setTab] = useState<Tab>('scan')

  useEffect(() => {
    void initApp()
  }, [])

  if (!state.ready) return <div className="loading">Loading…</div>

  const scanning = state.scan.phase === 'fetching' || state.scan.phase === 'analyzing'

  const counts: Record<Tab, number> = {
    scan: 0,
    blunders: state.blunders.length,
    openings: state.openingErrors.length,
    endgames: state.endgames.length,
    settings: 0,
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>Blunder Tracker</h1>
        {scanning && <span className="scanning">scanning…</span>}
        {state.username && <span className="handle">@{state.username}</span>}
      </header>

      <InstallBanner />

      <main>
        {tab === 'scan' && <ScanPanel />}
        {tab === 'blunders' && <BlundersPanel />}
        {tab === 'openings' && <OpeningsPanel />}
        {tab === 'endgames' && <EndgamesPanel />}
        {tab === 'settings' && <SettingsPanel />}
      </main>

      <nav className="tabbar">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? 'active' : ''}
            onClick={() => setTab(item.id)}
          >
            <span>{item.label}</span>
            {counts[item.id] > 0 && <span className="badge">{counts[item.id]}</span>}
          </button>
        ))}
      </nav>
    </div>
  )
}
