import { useState } from 'react'
import { ENGINE_ID } from '../analysis/engine'
import { DEFAULT_SETTINGS, type ScanSettings } from '../analysis/types'
import { exportData, importData, importSeed, pendingGames, resetData, updateSettings } from '../state/actions'
import { useAppState } from '../state/store'

const WIN_THRESHOLDS = [100, 150, 200, 300]
const FLIP_THRESHOLDS = [-50, -100, -150, -200, -300]
const SCREEN_NODES = [2500, 5000, 10000, 20000]
const VERIFY_NODES = [20000, 50000, 100000]
const LIMITS = [200, 500, 1000]

export function SettingsPanel() {
  const state = useAppState()
  const { settings, games, engine, engineError } = state
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const pending = pendingGames(state).length
  const withStamp = state.games.find((game) => game.analyzed)?.analyzed

  const change = (patch: Partial<ScanSettings>) => updateSettings(patch)

  const handleImport = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setMessage(null)
    try {
      await importData(file)
      setMessage(`Imported ${file.name}`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Import failed')
    } finally {
      setBusy(false)
    }
  }

  const handleExport = async () => {
    setBusy(true)
    setMessage(null)
    try {
      await exportData()
      setMessage('Cache exported — send the file to your phone and import it there.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Export failed')
    } finally {
      setBusy(false)
    }
  }

  const handleSeed = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const summary = await importSeed()
      setMessage(
        `Loaded the family cache: ${summary.games} games, ${summary.blunders} blunders, ${summary.openingErrors} opening errors, ${summary.endgames} endgames`,
      )
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load the published cache')
    } finally {
      setBusy(false)
    }
  }

  const handleReset = async () => {
    if (!confirm('Delete every scanned game, blunder, opening error and endgame from this device?')) return
    setBusy(true)
    await resetData()
    setBusy(false)
    setMessage('Local data deleted')
  }

  return (
    <section className="panel">
      <h2>Settings</h2>

      <div className="card">
        <h3>What counts as a blunder</h3>
        <label htmlFor="win">You were at least</label>
        <select id="win" value={settings.winThreshold} onChange={(event) => change({ winThreshold: Number(event.target.value) })}>
          {WIN_THRESHOLDS.map((value) => (
            <option key={value} value={value}>
              +{(value / 100).toFixed(1)}
            </option>
          ))}
        </select>
        <label htmlFor="flip">…and the move dropped you to at most</label>
        <select
          id="flip"
          value={settings.flipThreshold}
          onChange={(event) => change({ flipThreshold: Number(event.target.value) })}
        >
          {FLIP_THRESHOLDS.map((value) => (
            <option key={value} value={value}>
              {(value / 100).toFixed(1)}
            </option>
          ))}
        </select>
        <p className="hint">Both sides of the swing have to hold at full verification depth.</p>
      </div>

      <div className="card">
        <h3>Engine effort</h3>
        <label htmlFor="screen">Screening depth (nodes per position)</label>
        <select
          id="screen"
          value={settings.screenNodes}
          onChange={(event) => change({ screenNodes: Number(event.target.value) })}
        >
          {SCREEN_NODES.map((value) => (
            <option key={value} value={value}>
              {value.toLocaleString()}
            </option>
          ))}
        </select>
        <label htmlFor="verify">Verification depth (nodes)</label>
        <select
          id="verify"
          value={settings.verifyNodes}
          onChange={(event) => change({ verifyNodes: Number(event.target.value) })}
        >
          {VERIFY_NODES.map((value) => (
            <option key={value} value={value}>
              {value.toLocaleString()}
            </option>
          ))}
        </select>
        <label htmlFor="limit">Games to check</label>
        <select id="limit" value={settings.limit} onChange={(event) => change({ limit: Number(event.target.value) })}>
          {LIMITS.map((value) => (
            <option key={value} value={value}>
              last {value}
            </option>
          ))}
        </select>
        <p className="hint">
          Blitz and rapid games only. Changing any of these re-analyses your games; cached positions are reused.
        </p>
        {pending > 0 && games.length > 0 && <p className="hint warn">{pending} games need a re-scan with these settings.</p>}
        <button
          type="button"
          className="ghost"
          onClick={() => change({ ...DEFAULT_SETTINGS })}
          disabled={JSON.stringify(settings) === JSON.stringify(DEFAULT_SETTINGS)}
        >
          Reset to defaults
        </button>
      </div>

      <div className="card">
        <h3>Move data between devices</h3>
        <p className="hint">
          Export on the laptop after scanning there, then import the file on the phone. Importing merges — nothing is
          overwritten.
        </p>
        <button type="button" className="primary" onClick={handleSeed} disabled={busy}>
          Load the pre-analysed family cache
        </button>
        <div className="row">
          <button type="button" className="ghost" onClick={handleExport} disabled={busy || games.length === 0}>
            Export cache
          </button>
          <label className="ghost button">
            Import cache
            <input
              type="file"
              accept="application/json,.json"
              onChange={(event) => void handleImport(event.target.files?.[0])}
              hidden
            />
          </label>
        </div>
      </div>

      <div className="card">
        <h3>Local data</h3>
        <p className="hint">Everything stays on this device. Nothing is uploaded anywhere.</p>
        <p className="hint">
          {state.username
            ? `@${state.username}: ${state.games.length} games, ${state.blunders.length} blunders, ${state.openingErrors.length} opening errors, ${state.endgames.length} endgames stored. ${
                pending > 0 ? `${pending} would be re-analysed.` : 'Nothing needs re-analysing.'
              }`
            : 'No username selected yet.'}
        </p>
        {withStamp && (
          <p className="hint">
            Cached analysis was made with {withStamp.screenNodes.toLocaleString()}/
            {withStamp.verifyNodes.toLocaleString()} nodes at {withStamp.winThreshold / 100} → {withStamp.flipThreshold / 100}
            {pending > 0 ? ' (your current settings differ).' : ' (matches your current settings).'}
          </p>
        )}
        <button type="button" className="danger" onClick={() => void handleReset()} disabled={busy}>
          Delete all local data
        </button>
      </div>

      <div className="card">
        <h3>About</h3>
        <p className="hint">Engine: {ENGINE_ID} ({engine === 'ready' ? 'loaded' : engine})</p>
        {engineError && <p className="hint warn">{engineError}</p>}
        <p className="hint">
          Open source: Stockfish (GPL-3.0), chess.js (BSD-2-Clause), react-chessboard (MIT), React (MIT). Game data from
          the public chess.com API.
        </p>
      </div>

      {message && <p className="hint">{message}</p>}
    </section>
  )
}
