import { useMemo, useState } from 'react'
import { formatCp, toWhitePov, type OpeningError } from '../analysis/types'
import { useAppState } from '../state/store'
import { formatDate } from './format'
import { OpeningErrorDrill } from './OpeningErrorDrill'

type Filter = 'all' | 'white' | 'black'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'white', label: 'White' },
  { id: 'black', label: 'Black' },
]

export function OpeningsPanel() {
  const { openingErrors } = useAppState()
  const [filter, setFilter] = useState<Filter>('all')
  const [active, setActive] = useState<OpeningError | null>(null)

  const filtered = useMemo(
    () => openingErrors.filter((error) => filter === 'all' || error.color === filter),
    [openingErrors, filter],
  )

  if (active) return <OpeningErrorDrill error={active} onExit={() => setActive(null)} />

  return (
    <section className="panel">
      <div className="row between">
        <h2>Opening errors</h2>
        <span className="count">{filtered.length}</span>
      </div>

      <div className="chips">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`chip ${filter === item.id ? 'active' : ''}`}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 && (
        <p className="hint">
          {openingErrors.length === 0
            ? 'No opening advantages were thrown away yet. Run a scan first.'
            : 'No opening errors for this colour filter.'}
        </p>
      )}

      <ul className="list">
        {filtered.map((error) => (
          <li key={error.id} className="card">
            <div className="row between">
              <strong>{error.opening ?? `Move ${error.moveNumber} error`}</strong>
              <span className="eval-swing">
                {formatCp(toWhitePov(error.cp, error.color))} → {formatCp(toWhitePov(error.cpAfter, error.color))}
              </span>
            </div>
            <p className="hint">
              {formatDate(error.playedAt)} · {error.timeClass} vs {error.opponent}
              {error.opponentRating ? ` (${error.opponentRating})` : ''} · you were{' '}
              {error.color === 'white' ? 'White' : 'Black'}
            </p>
            {error.line && <p className="hint">{error.line}</p>}
            <p className="hint">
              Move {error.moveNumber}: you played <strong>{error.played.san}</strong> · best was{' '}
              <strong>{error.best.san}</strong>
              {error.attempts > 0 && ` · kept ${error.solved}/${error.attempts}`}
            </p>
            <div className="row">
              <button type="button" className="ghost" onClick={() => setActive(error)}>
                Train vs engine
              </button>
              <a className="ghost button" href={error.gameUrl} target="_blank" rel="noreferrer">
                View game ↗
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
