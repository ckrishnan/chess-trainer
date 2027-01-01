import { useMemo, useState } from 'react'
import { formatCp, toWhitePov, type Endgame } from '../analysis/types'
import { useAppState } from '../state/store'
import { EndgameDrill } from './EndgameDrill'
import { formatDate } from './format'

type Filter = 'all' | 'white' | 'black'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'white', label: 'White' },
  { id: 'black', label: 'Black' },
]

export function EndgamesPanel() {
  const { endgames } = useAppState()
  const [filter, setFilter] = useState<Filter>('all')
  const [active, setActive] = useState<Endgame | null>(null)

  const filtered = useMemo(
    () => endgames.filter((endgame) => filter === 'all' || endgame.color === filter),
    [endgames, filter],
  )

  if (active) return <EndgameDrill endgame={active} onExit={() => setActive(null)} />

  return (
    <section className="panel">
      <div className="row between">
        <h2>Endgames</h2>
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
          {endgames.length === 0
            ? 'No winning endgames were thrown away yet. Run a scan first.'
            : 'No endgames for this colour filter.'}
        </p>
      )}

      <ul className="list">
        {filtered.map((endgame) => (
          <li key={endgame.id} className="card">
            <div className="row between">
              <strong>{endgame.material}</strong>
              <span className="eval-swing">{formatCp(toWhitePov(endgame.cp, endgame.color))}</span>
            </div>
            <p className="hint">
              {formatDate(endgame.playedAt)} · {endgame.timeClass} vs {endgame.opponent}
              {endgame.opponentRating ? ` (${endgame.opponentRating})` : ''} · you were{' '}
              {endgame.color === 'white' ? 'White' : 'Black'}
            </p>
            <p className="hint">
              Winning endgame, lost the game.
              {endgame.attempts > 0 && ` · converted ${endgame.converted}/${endgame.attempts}`}
            </p>
            <div className="row">
              <button type="button" className="ghost" onClick={() => setActive(endgame)}>
                Train vs engine
              </button>
              <a className="ghost button" href={endgame.gameUrl} target="_blank" rel="noreferrer">
                View game ↗
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
