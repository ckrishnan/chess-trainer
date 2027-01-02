import { formatDate } from './format'

interface GameMetaProps {
  playedAt: number
  timeClass: string
  opponent: string
  opponentRating?: number
  gameUrl: string
}

/** Date, time class, opponent and a link to the game, shown under the drills. */
export function GameMeta({ playedAt, timeClass, opponent, opponentRating, gameUrl }: GameMetaProps) {
  return (
    <p className="hint">
      {formatDate(playedAt)} · {timeClass} vs {opponent}
      {opponentRating ? ` (${opponentRating})` : ''} ·{' '}
      <a href={gameUrl} target="_blank" rel="noreferrer">
        view game ↗
      </a>
    </p>
  )
}
