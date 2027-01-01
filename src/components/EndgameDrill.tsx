import { Chess } from 'chess.js'
import { useEffect, useRef, useState } from 'react'
import { ELO_CHOICES } from '../analysis/strength'
import { evalToCp, formatCp, toWhitePov, type Endgame } from '../analysis/types'
import { getEngine, recordEndgameResult, setTrainerElo } from '../state/actions'
import { useAppState } from '../state/store'
import { Board } from './Board'
import { formatDate } from './format'

interface EndgameDrillProps {
  endgame: Endgame
  onExit: () => void
}

type Status = 'playing' | 'engine' | 'won' | 'drawn' | 'lost'

const MAX_PLIES = 200
/** Search budget for the evaluation bar; short enough to stay out of the way. */
const EVAL_NODES = 20000

function toMove(color: 'white' | 'black'): 'w' | 'b' {
  return color === 'white' ? 'w' : 'b'
}

function playMove(game: Chess, uci: string): string | null {
  try {
    const move = game.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.slice(4, 5) || undefined,
    })
    return move ? move.san : null
  } catch {
    return null
  }
}

/** Practice a winning endgame against the engine at a chosen Elo. */
export function EndgameDrill({ endgame, onExit }: EndgameDrillProps) {
  const { trainerElo, settings } = useAppState()
  const [game, setGame] = useState(() => new Chess(endgame.fen))
  const [fen, setFen] = useState(endgame.fen)
  const [status, setStatus] = useState<Status>('playing')
  const [hint, setHint] = useState<string | null>(null)
  const [moves, setMoves] = useState<string[]>([])
  const [evalCp, setEvalCp] = useState<number | null>(null)
  const runRef = useRef(0)

  const userTurn = fen.split(' ')[1] === toMove(endgame.color)
  const finished = status === 'won' || status === 'drawn' || status === 'lost'

  // Refresh the evaluation while the player is thinking, never while the engine is replying.
  useEffect(() => {
    if (status !== 'playing' || !userTurn) return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const engine = await getEngine()
        const analysis = await engine.analyze(fen, EVAL_NODES)
        if (cancelled) return
        const cp = evalToCp({ cp: analysis.cp, mate: analysis.mate })
        setEvalCp(fen.split(' ')[1] === 'w' ? cp : -cp)
      } catch {
        // Leave the bar as it was; the drill itself is unaffected.
      }
    }, 60)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [fen, status, userTurn])

  const finish = (): boolean => {
    if (game.isCheckmate()) {
      const userWon = game.turn() !== toMove(endgame.color)
      setStatus(userWon ? 'won' : 'lost')
      void recordEndgameResult(endgame.id, userWon)
      return true
    }
    if (game.isDraw() || game.history().length >= MAX_PLIES) {
      setStatus('drawn')
      void recordEndgameResult(endgame.id, false)
      return true
    }
    return false
  }

  const handleMove = async (uci: string) => {
    if (status !== 'playing' || !userTurn) return
    const san = playMove(game, uci)
    if (!san) return
    setMoves((list) => [...list, san])
    setFen(game.fen())
    setHint(null)
    if (finish()) return

    setStatus('engine')
    const run = runRef.current
    try {
      const engine = await getEngine()
      const reply = await engine.play(game.fen(), trainerElo)
      if (run !== runRef.current) return
      if (reply) {
        const replySan = playMove(game, reply)
        if (replySan) setMoves((list) => [...list, replySan])
        setFen(game.fen())
      }
    } catch {
      // Leave the position as it is; the player can try again.
    }
    if (!finish()) setStatus('playing')
  }

  const restart = () => {
    runRef.current++
    setGame(new Chess(endgame.fen))
    setFen(endgame.fen)
    setStatus('playing')
    setMoves([])
    setHint(null)
  }

  const takeBack = () => {
    if (status !== 'playing' || !userTurn || game.history().length === 0) return
    game.undo()
    if (game.turn() !== toMove(endgame.color)) game.undo()
    setFen(game.fen())
    setMoves(game.history())
    setHint(null)
  }

  const showHint = async () => {
    try {
      const engine = await getEngine()
      const analysis = await engine.analyze(fen, settings.verifyNodes)
      setHint(analysis.bestMove)
    } catch {
      setHint(null)
    }
  }

  return (
    <div className="drill">
      <header className="drill-head">
        <button type="button" className="ghost" onClick={onExit}>
          ← Back
        </button>
        <span>
          {endgame.material} · you were {endgame.color === 'white' ? 'White' : 'Black'} (eval{' '}
          {formatCp(toWhitePov(endgame.cp, endgame.color))})
        </span>
      </header>

      <div className="card row between">
        <label htmlFor="elo" className="hint">
          Engine strength
        </label>
        <select id="elo" value={trainerElo} onChange={(event) => setTrainerElo(Number(event.target.value))}>
          {ELO_CHOICES.map((elo) => (
            <option key={elo} value={elo}>
              {elo}
            </option>
          ))}
        </select>
      </div>

      <Board
        fen={fen}
        orientation={endgame.color}
        interactive={status === 'playing' && userTurn}
        onMove={status === 'playing' && userTurn ? handleMove : undefined}
        arrows={hint ? [{ from: hint.slice(0, 2), to: hint.slice(2, 4) }] : []}
        evalCp={evalCp}
      />

      {status === 'engine' && <p className="status">Engine is thinking…</p>}

      {finished && (
        <div className={`card ${status === 'won' ? 'good' : status === 'drawn' ? '' : 'bad'}`}>
          <strong>
            {status === 'won'
              ? 'Converted! 🎉'
              : status === 'drawn'
                ? 'Drawn — the win slipped'
                : 'Lost from a winning position'}
          </strong>
        </div>
      )}

      {status === 'playing' && (
        <div className="row">
          <button type="button" className="ghost" onClick={showHint} disabled={!userTurn}>
            Hint
          </button>
          <button type="button" className="ghost" onClick={takeBack} disabled={!userTurn || moves.length === 0}>
            Take back
          </button>
          <button type="button" className="ghost" onClick={restart}>
            Restart
          </button>
        </div>
      )}

      {finished && (
        <div className="row">
          <button type="button" className="primary" onClick={restart}>
            Play again
          </button>
          <button type="button" className="ghost" onClick={onExit}>
            Back to list
          </button>
        </div>
      )}

      <p className="hint">
        {formatDate(endgame.playedAt)} · {endgame.timeClass} vs {endgame.opponent}
        {endgame.opponentRating ? ` (${endgame.opponentRating})` : ''} ·{' '}
        <a href={endgame.gameUrl} target="_blank" rel="noreferrer">
          view game ↗
        </a>
      </p>
      {moves.length > 0 && <p className="hint">Moves: {moves.join(' ')}</p>}
    </div>
  )
}
