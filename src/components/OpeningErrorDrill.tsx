import { formatCp, toWhitePov, type OpeningError } from '../analysis/types'
import { recordOpeningResult } from '../state/actions'
import { GameMeta } from './GameMeta'
import { PositionDrill } from './PositionDrill'

interface OpeningErrorDrillProps {
  error: OpeningError
  onExit: () => void
}

/** Replay the opening position where the advantage was thrown away against the engine. */
export function OpeningErrorDrill({ error, onExit }: OpeningErrorDrillProps) {
  const colorName = error.color === 'white' ? 'White' : 'Black'
  return (
    <PositionDrill
      startFen={error.fen}
      color={error.color}
      title={`${error.opening ?? `Move ${error.moveNumber}`} · you were ${colorName} (eval ${formatCp(
        toWhitePov(error.cp, error.color),
      )})`}
      note={
        <>
          {error.line && <strong>{error.line}</strong>}
          {error.line ? ' · ' : ''}
          you played {error.played.san}, best was {error.best.san}
        </>
      }
      messages={{ won: 'Advantage kept! 🎉', drawn: 'Drawn — the advantage slipped', lost: 'Lost the advantage' }}
      footer={
        <GameMeta
          playedAt={error.playedAt}
          timeClass={error.timeClass}
          opponent={error.opponent}
          opponentRating={error.opponentRating}
          gameUrl={error.gameUrl}
        />
      }
      onResult={(solved) => void recordOpeningResult(error.id, solved)}
      onExit={onExit}
    />
  )
}
