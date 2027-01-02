import { useEffect, useState } from 'react'
import type { StampDiff } from '../analysis/scan'
import { formatCp } from '../analysis/types'
import {
  adoptCachedSettings,
  cancelScan,
  importSeed,
  pendingGames,
  pendingSummary,
  setUsername,
  startScan,
} from '../state/actions'
import { FAMILY_USERNAMES, useAppState } from '../state/store'
import { formatDuration, formatRelative } from './format'

const FIELD_LABEL: Record<StampDiff['field'], string> = {
  engine: 'engine',
  screenNodes: 'screen depth',
  verifyNodes: 'verify depth',
  winThreshold: 'winning threshold',
  flipThreshold: 'flip threshold',
  version: 'analysis version',
}

function describeDiffs(diffs: StampDiff[]): string {
  return diffs
    .map((diff) => {
      if (diff.field === 'version') return 'opening-error detection added'
      const isThreshold = diff.field === 'winThreshold' || diff.field === 'flipThreshold'
      const cached = isThreshold ? formatCp(Number(diff.cached)) : String(diff.cached)
      const current = isThreshold ? formatCp(Number(diff.current)) : String(diff.current)
      return `${FIELD_LABEL[diff.field]} ${cached} → ${current}`
    })
    .join(', ')
}

function pendingReason(diffs: StampDiff[]): string {
  const settingsDiffs = diffs.filter((diff) => diff.field !== 'version')
  const parts: string[] = []
  if (settingsDiffs.length > 0) parts.push(`your settings differ from the cached analysis (${describeDiffs(settingsDiffs)})`)
  if (diffs.some((diff) => diff.field === 'version')) parts.push('the cached analysis predates opening errors')
  return parts.join(' and ')
}

export function ScanPanel() {
  const state = useAppState()
  const { username, scan, games, blunders, endgames, openingErrors, settings } = state
  const [name, setName] = useState(username ?? '')
  const [now, setNow] = useState(0)
  const [seedMessage, setSeedMessage] = useState<string | null>(null)
  const busy = scan.phase === 'fetching' || scan.phase === 'analyzing'
  const pending = pendingGames(state)
  const summary = pendingSummary(state)

  useEffect(() => {
    if (!busy) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [busy])

  const elapsed = busy && scan.startedAt ? Math.max(0, (now - scan.startedAt) / 1000) : 0
  const rate = scan.gamesDone > 0 && elapsed > 0 ? scan.gamesDone / elapsed : 0
  const remaining = scan.gamesTotal - scan.gamesDone
  const eta = busy && rate > 0 ? formatDuration(remaining / rate) : null
  const percent = scan.gamesTotal > 0 ? Math.min(100, Math.round((scan.gamesDone / scan.gamesTotal) * 100)) : 0

  const loadSeed = async () => {
    setSeedMessage(null)
    try {
      const summary = await importSeed()
      setSeedMessage(
        `Loaded ${summary.games} games, ${summary.blunders} blunders, ${summary.openingErrors} opening errors and ${summary.endgames} endgames. Pick your username above.`,
      )
    } catch (error) {
      setSeedMessage(error instanceof Error ? error.message : 'Could not load the family cache')
    }
  }

  const beginScan = async (value: string) => {
    const trimmed = value.trim().toLowerCase()
    if (!trimmed) return
    if (trimmed !== username) await setUsername(trimmed)
    await startScan()
  }

  const whiteBlunders = blunders.filter((b) => b.color === 'white').length
  const blackBlunders = blunders.length - whiteBlunders

  return (
    <section className="panel">
      <h2>Scan your chess.com games</h2>

      {!username && (
        <form
          className="card"
          onSubmit={(event) => {
            event.preventDefault()
            void beginScan(name)
          }}
        >
          <label htmlFor="username">chess.com username</label>
          <input
            id="username"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. hikaru"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <div className="chips">
            {FAMILY_USERNAMES.map((member) => (
              <button
                key={member}
                type="button"
                className="chip"
                onClick={() => {
                  setName(member)
                  void setUsername(member)
                }}
              >
                {member}
              </button>
            ))}
          </div>
          <button type="submit" className="primary" disabled={!name.trim()}>
            Check last {settings.limit} games
          </button>
          <button type="button" className="ghost" onClick={() => void loadSeed()}>
            Load the pre-analysed family cache
          </button>
          {seedMessage && <p className="hint">{seedMessage}</p>}
          <p className="hint">
            Only blitz and rapid games are analysed. Everything runs on this device.
          </p>
        </form>
      )}

      {username && (
        <div className="card">
          <div className="row between">
            <strong>@{username}</strong>
            <button type="button" className="ghost" onClick={() => void setUsername('')}>
              change
            </button>
          </div>
          {busy ? (
            <button type="button" className="danger" onClick={cancelScan}>
              Stop scan
            </button>
          ) : (
            <button type="button" className="primary" onClick={() => void startScan()}>
              {games.length === 0
                ? `Check last ${settings.limit} games`
                : pending.length > 0
                  ? `Analyse ${pending.length} remaining game${pending.length === 1 ? '' : 's'}`
                  : 'Scan for new games'}
            </button>
          )}

          {!busy && games.length === 0 && (
            <>
              <p className="hint">
                Nothing analysed for @{username} on this device yet. Load the family cache to skip the scan, or scan
                Chess.com directly (about 5 min on a laptop, 10–15 min on a phone).
              </p>
              <button
                type="button"
                className="ghost"
                onClick={async () => {
                  await loadSeed()
                }}
              >
                Load the pre-analysed family cache
              </button>
            </>
          )}

          {!busy && pending.length > 0 && games.length > 0 && (
            <p className="hint warn">
              {summary.fresh > 0
                ? `${summary.fresh} of these ${games.length} games have never been analysed — scanning would run the engine over them (about 5 min on a laptop, 10–15 min on a phone).`
                : `${pendingReason(summary.diffs) || 'The cached analysis is out of date'}, so scanning would re-analyse ${summary.stale} games.`}
            </p>
          )}

          {!busy && summary.stale > 0 && summary.fresh === 0 && summary.diffs.some((diff) => diff.field !== 'version') && (
            <button type="button" className="ghost" onClick={adoptCachedSettings}>
              Use the analysed settings instead
            </button>
          )}
        </div>
      )}

      {busy && (
        <div className="card">
          <div className="progress">
            <div className="progress-fill" style={{ width: `${scan.phase === 'fetching' ? 8 : percent}%` }} />
          </div>
          <p className="status">
            {scan.phase === 'fetching'
              ? scan.message || 'Fetching games from chess.com…'
              : `${scan.gamesDone} / ${scan.gamesTotal} games analysed`}
          </p>
          <p className="hint">
            {scan.positions.toLocaleString()} positions evaluated
            {scan.blunders > 0 && ` · ${scan.blunders} blunders`}
            {scan.openingErrors > 0 && ` · ${scan.openingErrors} opening errors`}
            {scan.endgames > 0 && ` · ${scan.endgames} endgames`}
            {eta && ` · about ${eta} left`}
          </p>
          <p className="hint">The first scan takes a while on a phone (roughly 10–15 min). You can stop it and resume later.</p>
        </div>
      )}

      {!busy && scan.phase === 'error' && (
        <div className="card error">
          <strong>Scan failed</strong>
          <p>{scan.message}</p>
        </div>
      )}

      {!busy && scan.phase === 'cancelled' && (
        <div className="card">
          <strong>Scan stopped</strong>
          <p className="hint">Progress is saved — press scan again to continue.</p>
        </div>
      )}

      {games.length > 0 && !busy && (
        <div className="card">
          <h3>What we found</h3>
          <div className="stats">
            <div>
              <span className="stat-value">{games.length}</span>
              <span className="stat-label">games scanned</span>
            </div>
            <div>
              <span className="stat-value">{blunders.length}</span>
              <span className="stat-label">single-move blunders</span>
            </div>
            <div>
              <span className="stat-value">{openingErrors.length}</span>
              <span className="stat-label">opening errors</span>
            </div>
            <div>
              <span className="stat-value">{endgames.length}</span>
              <span className="stat-label">winning endgames lost</span>
            </div>
          </div>
          <p className="hint">
            White {whiteBlunders} · Black {blackBlunders}
            {scan.finishedAt ? ` · scanned ${formatRelative(scan.finishedAt)}` : ''}
          </p>
        </div>
      )}
    </section>
  )
}
