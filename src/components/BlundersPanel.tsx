import { useMemo, useState } from 'react'
import { formatCp, toWhitePov, type Blunder } from '../analysis/types'
import { useAppState } from '../state/store'
import { BlunderDrill } from './BlunderDrill'
import { formatDate } from './format'

type Filter = 'all' | 'white' | 'black'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'white', label: 'White' },
  { id: 'black', label: 'Black' },
]

export function BlundersPanel() {
  const { blunders } = useAppState()
  const [filter, setFilter] = useState<Filter>('all')
  const [session, setSession] = useState<Blunder[] | null>(null)

  const filtered = useMemo(
    () => blunders.filter((blunder) => filter === 'all' || blunder.color === filter),
    [blunders, filter],
  )

  if (session) return <BlunderDrill items={session} onExit={() => setSession(null)} />

  return (
    <section className="panel">
      <div className="row between">
        <h2>Blunders</h2>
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

      {filtered.length > 0 ? (
        <button type="button" className="primary" onClick={() => setSession(filtered)}>
          Drill these {filtered.length} blunders
        </button>
      ) : (
        <p className="hint">
          {blunders.length === 0
            ? 'No blunders found yet. Run a scan first.'
            : 'No blunders for this colour filter.'}
        </p>
      )}

      <ul className="list">
        {filtered.map((blunder) => (
          <li key={blunder.id} className="card blunder-card">
            <div className="row between">
              <strong>
                Move {blunder.moveNumber} · {blunder.color === 'white' ? 'White' : 'Black'}
              </strong>
              <span className="eval-swing">
                {formatCp(toWhitePov(blunder.cpBefore, blunder.color))} →{' '}
                {formatCp(toWhitePov(blunder.cpAfter, blunder.color))}
              </span>
            </div>
            <p className="hint">
              {formatDate(blunder.playedAt)} · {blunder.timeClass} vs {blunder.opponent}
              {blunder.opponentRating ? ` (${blunder.opponentRating})` : ''}
            </p>
            <p className="hint">
              you played <strong>{blunder.played.san}</strong> · best was <strong>{blunder.best.san}</strong>
              {blunder.attempts > 0 && ` · drilled ${blunder.solved}/${blunder.attempts}`}
            </p>
            <div className="row">
              <button
                type="button"
                className="ghost"
                onClick={() => setSession([blunder, ...filtered.filter((item) => item.id !== blunder.id)])}
              >
                Drill
              </button>
              <a className="ghost button" href={blunder.gameUrl} target="_blank" rel="noreferrer">
                View game ↗
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
