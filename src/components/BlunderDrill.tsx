import { Chess } from 'chess.js'
import { useEffect, useMemo, useState } from 'react'
import { buildLine, moveLabels } from '../analysis/pgn'
import { evalToCp, formatCp, toWhitePov, type Blunder } from '../analysis/types'
import { getEngine, recordBlunderResult } from '../state/actions'
import { useAppState } from '../state/store'
import { Board } from './Board'
import { formatDate } from './format'

interface BlunderDrillProps {
  items: Blunder[]
  onExit: () => void
}

type Phase = 'ask' | 'checking' | 'wrong' | 'correct' | 'revealed'

/** One attempt plus two retries before the answer is shown. */
const MAX_TRIES = 3
const STUDY_NODES = 20000
/** Engine principal variations run long; a short line is what teaches the pattern. */
const MAX_LINE_MOVES = 8

export function BlunderDrill({ items, onExit }: BlunderDrillProps) {
  const { settings } = useAppState()
  const [queue, setQueue] = useState(items)
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>('ask')
  const [fen, setFen] = useState(items[0]?.fenBefore ?? '')
  const [playedSan, setPlayedSan] = useState<string | null>(null)
  const [resultCp, setResultCp] = useState<number | null>(null)
  const [tries, setTries] = useState(0)
  const [step, setStep] = useState(0)
  const [studyCp, setStudyCp] = useState<number | null>(null)
  const [tally, setTally] = useState({ solved: 0, missed: 0 })

  const current = queue[index]
  const line = useMemo(() => {
    if (!current) return []
    const pv = (current.pv.length > 0 ? current.pv : [current.best.uci]).slice(0, MAX_LINE_MOVES)
    return buildLine(current.fenBefore, pv)
  }, [current])

  const labels = useMemo(
    () => moveLabels(current?.fenBefore ?? '', Math.max(0, line.length - 1)),
    [current, line.length],
  )

  const studying = phase === 'correct' || phase === 'revealed'
  const boardFen = !current ? '' : studying ? (line[step]?.fen ?? current.fenBefore) : fen

  // While stepping through the best line, keep the bar honest with a short search.
  useEffect(() => {
    if (!studying) return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const engine = await getEngine()
        const analysis = await engine.analyze(boardFen, STUDY_NODES)
        if (cancelled) return
        const cp = evalToCp({ cp: analysis.cp, mate: analysis.mate })
        setStudyCp(boardFen.split(' ')[1] === 'w' ? cp : -cp)
      } catch {
        // Leave the bar as it is; stepping still works.
      }
    }, 60)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [boardFen, studying])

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

  const resetForNext = (upcoming: Blunder | undefined) => {
    setPlayedSan(null)
    setResultCp(null)
    setTries(0)
    setStep(0)
    setStudyCp(null)
    setPhase('ask')
    if (upcoming) setFen(upcoming.fenBefore)
  }

  const finish = (solved: boolean, requeue: boolean) => {
    setTally((counts) =>
      solved ? { ...counts, solved: counts.solved + 1 } : { ...counts, missed: counts.missed + 1 },
    )
    if (requeue) setQueue((list) => [...list, current])
    void recordBlunderResult(current.id, solved)
  }

  const handleMove = async (uci: string) => {
    if (phase !== 'ask' && phase !== 'wrong') return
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
      if (cp >= settings.winThreshold - 25) {
        setStep(0)
        setPhase('correct')
        finish(true, false)
        return
      }
      const used = tries + 1
      setTries(used)
      if (used >= MAX_TRIES) {
        setStep(0)
        setPhase('revealed')
        finish(false, true)
      } else {
        // Hand the puzzle back, with the move they just tried still described above the board.
        setFen(current.fenBefore)
        setPhase('wrong')
      }
    } catch {
      setPhase('wrong')
    }
  }

  const showSolution = () => {
    setStep(0)
    setPlayedSan(null)
    setResultCp(null)
    setPhase('revealed')
    finish(false, false)
  }

  const next = () => {
    const nextIndex = index + 1
    setIndex(nextIndex)
    resetForNext(queue[nextIndex])
  }

  const triesLeft = Math.max(0, MAX_TRIES - tries)
  const userEval = (cp: number) => formatCp(toWhitePov(cp, current.color))
  const barCp = studying
    ? studyCp
    : phase === 'checking'
      ? resultCp === null
        ? null
        : toWhitePov(resultCp, current.color)
      : toWhitePov(current.cpBefore, current.color)

  const stepMove = studying && step > 0 ? line[step]?.san : null
  const stepArrow = studying ? (line[step + 1]?.san ? line[step] : null) : null
  const arrowUci = studying
    ? (current.pv.length > 0 ? current.pv : [current.best.uci]).slice(0, MAX_LINE_MOVES)[step]
    : undefined
  const arrows =
    stepArrow && arrowUci
      ? [{ from: arrowUci.slice(0, 2), to: arrowUci.slice(2, 4) }]
      : []
  const highlightSquares = arrowUci ? [arrowUci.slice(0, 2), arrowUci.slice(2, 4)] : []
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
        <strong>{userEval(current.cpBefore)}</strong>. Find a move that keeps your advantage.
      </p>

      <Board
        fen={boardFen}
        orientation={current.color}
        interactive={phase === 'ask' || phase === 'wrong'}
        onMove={phase === 'ask' || phase === 'wrong' ? handleMove : undefined}
        arrows={arrows}
        highlight={studying ? highlightSquares : []}
        evalCp={barCp}
      />

      {phase === 'checking' && <p className="status">Checking your move…</p>}

      {phase === 'wrong' && (
        <div className="card bad">
          <p>
            ✗ <strong>{playedSan}</strong> would drop you to {userEval(resultCp ?? 0)}.{' '}
            {triesLeft === 1 ? '1 try left.' : `${triesLeft} tries left.`}
          </p>
          <p className="hint">Try another move from the same position.</p>
        </div>
      )}

      {studying && (
        <div className={`card ${phase === 'correct' ? 'good' : 'bad'}`}>
          {phase === 'correct' && (
            <p>
              ✓ <strong>{playedSan}</strong> keeps your advantage — evaluation {userEval(resultCp ?? current.cpBefore)}.
            </p>
          )}
          {phase === 'revealed' && tries >= MAX_TRIES && (
            <p>
              ✗ Out of tries. The best move was <strong>{current.best.san}</strong> — evaluation{' '}
              {userEval(current.cpBefore)}.
            </p>
          )}
          {phase === 'revealed' && tries < MAX_TRIES && (
            <p>
              Best move: <strong>{current.best.san}</strong> — evaluation {userEval(current.cpBefore)}
            </p>
          )}

          {line.length > 1 && (
            <div className="line-stepper">
              <div className="row between">
                <button
                  type="button"
                  className="ghost"
                  aria-label="Previous move"
                  disabled={step === 0}
                  onClick={() => setStep((value) => Math.max(0, value - 1))}
                >
                  ◀
                </button>
                <span className="hint">
                  {step === 0 ? 'The best move and what follows' : `After ${stepMove} — move ${step} of ${line.length - 1}`}
                </span>
                <button
                  type="button"
                  className="ghost"
                  aria-label="Next move"
                  disabled={step >= line.length - 1}
                  onClick={() => setStep((value) => Math.min(line.length - 1, value + 1))}
                >
                  ▶
                </button>
              </div>
              <p className="line-moves">
                {line.slice(1).map((item, i) => (
                  <span key={i} className={`line-move ${i === step - 1 ? 'current' : ''}`}>
                    {labels[i] && <span className="line-number">{labels[i]}</span>}
                    {item.san}{' '}
                  </span>
                ))}
              </p>
            </div>
          )}

          <p className="hint">
            {formatDate(current.playedAt)} · {current.timeClass} vs {current.opponent}
            {current.opponentRating ? ` (${current.opponentRating})` : ''} ·{' '}
            <a href={current.gameUrl} target="_blank" rel="noreferrer">
              view game ↗
            </a>
          </p>
          <div className="row">
            <button type="button" className="primary" onClick={next}>
              Next
            </button>
          </div>
        </div>
      )}

      {(phase === 'ask' || phase === 'wrong') && (
        <div className="card">
          <p className="hint">
            {formatDate(current.playedAt)} · {current.timeClass} vs {current.opponent}
            {current.opponentRating ? ` (${current.opponentRating})` : ''} · you played {current.played.san}
          </p>
          <div className="row">
            <a className="ghost button" href={current.gameUrl} target="_blank" rel="noreferrer">
              View game ↗
            </a>
            <button type="button" className="ghost" onClick={showSolution}>
              Show solution
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
