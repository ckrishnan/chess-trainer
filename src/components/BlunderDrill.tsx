import { Chess } from 'chess.js'
import { useEffect, useMemo, useState } from 'react'
import { buildLine, moveLabels, type LinePosition } from '../analysis/pgn'
import { evalToCp, formatCp, toWhitePov, type Blunder } from '../analysis/types'
import { getEngine, recordBlunderResult } from '../state/actions'
import { useAppState } from '../state/store'
import { Board } from './Board'
import { formatDate } from './format'

interface BlunderDrillProps {
  items: Blunder[]
  onExit: () => void
}

type Phase = 'ask' | 'checking' | 'punished' | 'correct' | 'revealed'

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
  const [playedUci, setPlayedUci] = useState<string | null>(null)
  const [reply, setReply] = useState<{ uci: string; san: string } | null>(null)
  const [continuation, setContinuation] = useState<{ positions: LinePosition[]; pv: string[] } | null>(null)
  const [step, setStep] = useState(0)
  const [studyCp, setStudyCp] = useState<number | null>(null)
  const [tally, setTally] = useState({ solved: 0, missed: 0 })

  const current = queue[index]
  const blunderPv = useMemo(
    () => (current ? (current.pv.length > 0 ? current.pv : [current.best.uci]).slice(0, MAX_LINE_MOVES) : []),
    [current],
  )
  const blunderLine = useMemo(
    () => (current ? buildLine(current.fenBefore, blunderPv) : []),
    [current, blunderPv],
  )

  // After a correct move the board keeps the piece where the player put it and the
  // continuation plays on from there; after a miss it shows the best line from the puzzle.
  const studying = phase === 'correct' || phase === 'revealed'
  const studyPositions = phase === 'correct' ? (continuation?.positions ?? []) : blunderLine
  const studyPv = phase === 'correct' ? (continuation?.pv ?? []) : blunderPv
  const studyMoves = studyPositions.slice(1)
  const studyLabels = moveLabels(studyPositions[0]?.fen ?? current?.fenBefore ?? '', studyMoves.length)
  const boardFen = !current ? '' : studying ? (studyPositions[step]?.fen ?? fen) : fen

  // While stepping through the best line, keep the bar honest with a short search.
  useEffect(() => {
    if (!studying || step === 0) return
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
  }, [boardFen, studying, step])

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
    setPlayedUci(null)
    setReply(null)
    setContinuation(null)
    setResultCp(null)
    setTries(0)
    setStep(0)
    setStudyCp(null)
    setPhase('ask')
    if (upcoming) setFen(upcoming.fenBefore)
  }

  const tryAgain = () => {
    setPlayedSan(null)
    setPlayedUci(null)
    setReply(null)
    setContinuation(null)
    setResultCp(null)
    setFen(current.fenBefore)
    setPhase('ask')
  }

  const finish = (solved: boolean, requeue: boolean) => {
    setTally((counts) =>
      solved ? { ...counts, solved: counts.solved + 1 } : { ...counts, missed: counts.missed + 1 },
    )
    if (requeue) setQueue((list) => [...list, current])
    void recordBlunderResult(current.id, solved)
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
    setPlayedUci(uci)
    setFen(probe.fen())
    setPhase('checking')
    try {
      const engine = await getEngine()
      const analysis = await engine.analyze(probe.fen(), settings.verifyNodes)
      const cp = -evalToCp({ cp: analysis.cp, mate: analysis.mate })
      setResultCp(cp)
      if (cp >= settings.winThreshold - 25) {
        setStep(0)
        // Keep playing from the square the player chose.
        const pvMoves = (analysis.pv ?? '').split(' ').filter(Boolean).slice(0, MAX_LINE_MOVES)
        setContinuation({ positions: buildLine(probe.fen(), pvMoves), pv: pvMoves })
        setPhase('correct')
        finish(true, false)
        return
      }
      // The same search already knows how the opponent punishes the move.
      const replyUci = analysis.bestMove
      if (replyUci) {
        const after = new Chess(probe.fen())
        try {
          const answer = after.move({
            from: replyUci.slice(0, 2),
            to: replyUci.slice(2, 4),
            promotion: replyUci.slice(4, 5) || undefined,
          })
          setReply(answer ? { uci: replyUci, san: answer.san } : null)
        } catch {
          setReply(null)
        }
      }
      const used = tries + 1
      setTries(used)
      if (used >= MAX_TRIES) {
        setStep(0)
        setPhase('revealed')
        finish(false, true)
      } else {
        setPhase('punished')
      }
    } catch {
      setPhase('punished')
    }
  }

  const showSolution = () => {
    setStep(0)
    setPlayedSan(null)
    setPlayedUci(null)
    setReply(null)
    setContinuation(null)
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
  const opponentName = current.color === 'white' ? 'Black' : 'White'
  const userEval = (cp: number) => formatCp(toWhitePov(cp, current.color))
  // Step 0 is a position whose evaluation the drill already knows, so the bar matches the text
  // exactly; deeper steps are searched on demand.
  const barCp = studying
    ? step === 0
      ? toWhitePov(phase === 'correct' ? (resultCp ?? current.cpBefore) : current.cpBefore, current.color)
      : studyCp
    : (phase === 'checking' || phase === 'punished') && resultCp !== null
      ? toWhitePov(resultCp, current.color)
      : toWhitePov(current.cpBefore, current.color)

  const stepMove = studying && step > 0 ? (studyPositions[step]?.san ?? null) : null
  const arrowUci = studying ? studyPv[step] : undefined
  const arrowOf = (uci: string | undefined, color?: string) =>
    uci ? [{ from: uci.slice(0, 2), to: uci.slice(2, 4), ...(color ? { color } : {}) }] : []
  const arrows =
    phase === 'punished' && reply ? arrowOf(reply.uci, 'rgba(239, 68, 68, 0.9)') : arrowUci ? arrowOf(arrowUci) : []
  const highlightSquares =
    phase === 'punished' && playedUci
      ? [playedUci.slice(0, 2), playedUci.slice(2, 4)]
      : arrowUci
        ? [arrowUci.slice(0, 2), arrowUci.slice(2, 4)]
        : []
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
        interactive={phase === 'ask'}
        onMove={phase === 'ask' ? handleMove : undefined}
        arrows={arrows}
        highlight={studying || phase === 'punished' ? highlightSquares : []}
        evalCp={barCp}
      />

      {studying && studyMoves.length > 0 && (
        <div className="stepper">
          <button
            type="button"
            className="ghost stepper-btn"
            aria-label="Previous move"
            disabled={step === 0}
            onClick={() => setStep((value) => Math.max(0, value - 1))}
          >
            ◀
          </button>
          <span className="stepper-label">
            {step === 0
              ? phase === 'correct'
                ? 'Your move — now the continuation'
                : 'The best move'
              : `Move ${step} of ${studyMoves.length}${stepMove ? ` · ${stepMove}` : ''}`}
          </span>
          <button
            type="button"
            className="ghost stepper-btn"
            aria-label="Next move"
            disabled={step >= studyMoves.length}
            onClick={() => setStep((value) => Math.min(studyMoves.length, value + 1))}
          >
            ▶
          </button>
        </div>
      )}

      {phase === 'checking' && <p className="status">Checking your move…</p>}

      {phase === 'punished' && (
        <div className="card bad">
          <p>
            ✗ <strong>{playedSan}</strong> would drop you to {userEval(resultCp ?? 0)}
            {reply ? (
              <>
                {' '}
                — {opponentName} answers <strong>{reply.san}</strong>.
              </>
            ) : (
              '.'
            )}
          </p>
          <p className="hint">{triesLeft === 1 ? '1 try left.' : `${triesLeft} tries left.`}</p>
          <div className="row">
            <button type="button" className="primary" onClick={tryAgain}>
              Try again
            </button>
            <button type="button" className="ghost" onClick={showSolution}>
              Show solution
            </button>
          </div>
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
            <>
              {reply && (
                <p>
                  ✗ <strong>{playedSan}</strong> would drop you to {userEval(resultCp ?? 0)} — {opponentName} answers{' '}
                  <strong>{reply.san}</strong>.
                </p>
              )}
              <p>
                Out of tries. The best move was <strong>{current.best.san}</strong> — evaluation{' '}
                {userEval(current.cpBefore)}.
              </p>
            </>
          )}
          {phase === 'revealed' && tries < MAX_TRIES && (
            <p>
              Best move: <strong>{current.best.san}</strong> — evaluation {userEval(current.cpBefore)}
            </p>
          )}

          {studyMoves.length > 0 && (
            <p className="line-moves">
              {studyMoves.map((item, i) => (
                <span key={i} className={`line-move ${i === step - 1 ? 'current' : ''}`}>
                  {studyLabels[i] && <span className="line-number">{studyLabels[i]}</span>}
                  {item.san}{' '}
                </span>
              ))}
            </p>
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
            <button type="button" className="ghost" onClick={showSolution}>
              Show solution
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
