import { formatCp, toWhitePov, type Endgame } from '../analysis/types'
import { recordEndgameResult } from '../state/actions'
import { GameMeta } from './GameMeta'
import { PositionDrill } from './PositionDrill'

interface EndgameDrillProps {
  endgame: Endgame
  onExit: () => void
}

/** Practice a winning endgame against the engine at a chosen Elo. */
export function EndgameDrill({ endgame, onExit }: EndgameDrillProps) {
  return (
    <PositionDrill
      startFen={endgame.fen}
      color={endgame.color}
      title={`${endgame.material} · you were ${endgame.color === 'white' ? 'White' : 'Black'} (eval ${formatCp(
        toWhitePov(endgame.cp, endgame.color),
      )})`}
      messages={{ won: 'Converted! 🎉', drawn: 'Drawn — the win slipped', lost: 'Lost from a winning position' }}
      footer={
        <GameMeta
          playedAt={endgame.playedAt}
          timeClass={endgame.timeClass}
          opponent={endgame.opponent}
          opponentRating={endgame.opponentRating}
          gameUrl={endgame.gameUrl}
        />
      }
      onResult={(won) => void recordEndgameResult(endgame.id, won)}
      onExit={onExit}
    />
  )
}
