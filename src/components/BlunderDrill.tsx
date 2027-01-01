import { Chess } from 'chess.js'
import { useState } from 'react'
import { evalToCp, formatCp, toWhitePov, type Blunder } from '../analysis/types'
import { getEngine, recordBlunderResult } from '../state/actions'
import { useAppState } from '../state/store'
import { Board } from './Board'
import { formatDate } from './format'

interface BlunderDrillProps {
  items: Blunder[]
  onExit: () => void
}

type Phase = 'ask' | 'checking' | 'correct' | 'wrong' | 'revealed'

export function BlunderDrill({ items, onExit }: BlunderDrillProps) {
  const { settings } = useAppState()
  const [queue, setQueue] = useState(items)
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>('ask')
  const [fen, setFen] = useState(items[0]?.fenBefore ?? '')
  const [playedSan, setPlayedSan] = useState<string | null>(null)
  const [resultCp, setResultCp] = useState<number | null>(null)
  const [tally, setTally] = useState({ solved: 0, missed: 0 })

  const current = queue[index]

  if (!current) {
    return (
      <div className="drill">
        <header className="drill-head">
          <button type="button" className="ghost" onClick={onExit}>
            ← Back
          </button>
          <span>Session complete</span>
        </header>
        <div className="card">
          <h3>Session complete</h3>
          <p>
            {tally.solved} solved · {tally.missed} missed
          </p>
          <button type="button" className="primary" onClick={onExit}>
            Done
          </button>
        </div>
      </div>
    )
  }

  const handleMove = async (uci: string) => {
    if (phase !== 'ask') return
    const probe = new Chess(current.fenBefore)
    let san: string
    try {
      const move = probe.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.slice(4, 5) || undefined,
      })
      if (!move) return
      san = move.san
    } catch {
      return
    }
    setPlayedSan(san)
    setFen(probe.fen())
    setPhase('checking')
    try {
      const engine = await getEngine()
      const analysis = await engine.analyze(probe.fen(), settings.verifyNodes)
      const cp = -evalToCp({ cp: analysis.cp, mate: analysis.mate })
      setResultCp(cp)
      const ok = cp >= settings.winThreshold - 25
      setPhase(ok ? 'correct' : 'wrong')
      setTally((current) => (ok ? { ...current, solved: current.solved + 1 } : { ...current, missed: current.missed + 1 }))
      if (!ok) setQueue((items) => [...items, current])
      void recordBlunderResult(current.id, ok)
    } catch {
      setPhase('wrong')
    }
  }

  const reveal = () => {
    setFen(current.fenBefore)
    setPlayedSan(null)
    setResultCp(current.cpBefore)
    setPhase('revealed')
  }

  const next = () => {
    const nextIndex = index + 1
    setIndex(nextIndex)
    const upcoming = queue[nextIndex]
    if (upcoming) {
      setFen(upcoming.fenBefore)
      setPlayedSan(null)
      setResultCp(null)
      setPhase('ask')
    }
  }

  const showAnswer = phase === 'correct' || phase === 'wrong' || phase === 'revealed'

  // Everything on screen speaks from White's point of view; stored evals are from the player's.
  const barCp =
    phase === 'checking' || phase === 'correct' || phase === 'wrong'
      ? resultCp === null
        ? null
        : toWhitePov(resultCp, current.color)
      : toWhitePov(current.cpBefore, current.color)

  return (
    <div className="drill">
      <header className="drill-head">
        <button type="button" className="ghost" onClick={onExit}>
          ← Back
        </button>
        <span>
          Blunder {index + 1} / {queue.length} · solved {tally.solved}
        </span>
      </header>

      <p className="drill-prompt">
        Move {current.moveNumber} ({current.color}) — you were winning, evaluation{' '}
        <strong>{formatCp(toWhitePov(current.cpBefore, current.color))}</strong>. Find a move that keeps your advantage.
      </p>

      <Board
        fen={fen}
        orientation={current.color}
        interactive={phase === 'ask'}
        onMove={phase === 'ask' ? handleMove : undefined}
        arrows={phase === 'revealed' ? [{ from: current.best.uci.slice(0, 2), to: current.best.uci.slice(2, 4) }] : []}
        evalCp={barCp}
      />

      {phase === 'checking' && <p className="status">Checking your move…</p>}

      {showAnswer && (
        <div className={`card ${phase === 'correct' ? 'good' : phase === 'wrong' ? 'bad' : ''}`}>
          {phase === 'correct' && (
            <p>
              ✓ <strong>{playedSan}</strong> keeps your advantage — evaluation{' '}
              {formatCp(toWhitePov(resultCp ?? current.cpBefore, current.color))}.
            </p>
          )}
          {phase === 'wrong' && (
            <p>
              ✗ <strong>{playedSan}</strong> throws the win away — evaluation{' '}
              {formatCp(toWhitePov(resultCp ?? 0, current.color))}. Best was <strong>{current.best.san}</strong>.
            </p>
          )}
          {phase === 'revealed' && (
            <p>
              Best move: <strong>{current.best.san}</strong> — evaluation{' '}
              {formatCp(toWhitePov(current.cpBefore, current.color))}
            </p>
          )}
          {current.pv.length > 1 && <p className="hint">Main line: {current.pv.slice(0, 6).join(' ')}</p>}
          <p className="hint">
            {formatDate(current.playedAt)} · {current.timeClass} vs {current.opponent}
            {current.opponentRating ? ` (${current.opponentRating})` : ''} ·{' '}
            <a href={current.gameUrl} target="_blank" rel="noreferrer">
              view game ↗
            </a>
          </p>
          <div className="row">
            {phase !== 'revealed' && !(phase === 'correct' && playedSan === current.best.san) && (
              <button type="button" className="ghost" onClick={reveal}>
                Show best move
              </button>
            )}
            <button type="button" className="primary" onClick={next}>
              Next
            </button>
          </div>
        </div>
      )}

      {phase === 'ask' && (
        <div className="card">
          <p className="hint">
            {formatDate(current.playedAt)} · {current.timeClass} vs {current.opponent}
            {current.opponentRating ? ` (${current.opponentRating})` : ''} · you played {current.played.san}
          </p>
          <div className="row">
            <a className="ghost button" href={current.gameUrl} target="_blank" rel="noreferrer">
              View game ↗
            </a>
            <button type="button" className="ghost" onClick={reveal}>
              Show solution
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
