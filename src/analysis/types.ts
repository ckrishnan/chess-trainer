export type Color = 'white' | 'black'
export type TimeClass = 'blitz' | 'rapid'
export type GameResult = 'win' | 'loss' | 'draw'

export interface GameRecord {
  /** Owner of this record: which family member's games it came from. */
  username: string
  url: string
  timeClass: TimeClass
  timeControl: string
  rated: boolean
  endTime: number
  userColor: Color
  userResult: GameResult
  white: string
  black: string
  whiteRating?: number
  blackRating?: number
  eco?: string
  pgn: string
  analyzed?: AnalysisStamp
}

export interface AnalysisStamp {
  engine: string
  screenNodes: number
  verifyNodes: number
  winThreshold: number
  flipThreshold: number
  /** Bumped when the analysis starts producing new kinds of findings. */
  version?: number
  at: number
}

/** An engine evaluation of one position, always from the side-to-move point of view. */
export interface PositionEval {
  cp: number | null
  mate: number | null
  bestMove?: string
  pv?: string
  depth?: number
  nodes?: number
}

export interface Blunder {
  /** `${gameUrl}#${ply}` */
  id: string
  username: string
  gameUrl: string
  /** Half-moves played before the blunder was made. */
  ply: number
  moveNumber: number
  color: Color
  fenBefore: string
  played: { uci: string; san: string }
  best: { uci: string; san: string }
  /** Centipawns from the user's point of view. */
  cpBefore: number
  cpAfter: number
  pv: string[]
  depthBefore: number
  depthAfter: number
  opponent: string
  opponentRating?: number
  timeClass: TimeClass
  playedAt: number
  result: GameResult
  attempts: number
  solved: number
  lastAt?: number
}

export interface Endgame {
  /** `${gameUrl}#endgame` */
  id: string
  username: string
  gameUrl: string
  color: Color
  /** First position in the endgame where the user was clearly winning. */
  fen: string
  ply: number
  cp: number
  material: string
  opponent: string
  opponentRating?: number
  timeClass: TimeClass
  playedAt: number
  attempts: number
  converted: number
  lastAt?: number
}

/**
 * An advantage gained in the opening that was given back with one move:
 * the user was at least `winThreshold` up inside the first `OPENING_MOVES`
 * moves and the move dropped them to equality or worse.
 */
export interface OpeningError {
  /** `${gameUrl}#opening` */
  id: string
  username: string
  gameUrl: string
  color: Color
  /** Position before the bad move, with the user to move and holding the advantage. */
  fen: string
  ply: number
  moveNumber: number
  /** Centipawns from the user's point of view, before and after the bad move. */
  cp: number
  cpAfter: number
  played: { uci: string; san: string }
  best: { uci: string; san: string }
  /** SAN moves played before the bad move, e.g. "1. e4 e5 2. Nf3". */
  line: string
  /** Opening name taken from the game's ECO url, when there is one. */
  opening?: string
  pv: string[]
  depthBefore: number
  depthAfter: number
  opponent: string
  opponentRating?: number
  timeClass: TimeClass
  playedAt: number
  result: GameResult
  attempts: number
  solved: number
  lastAt?: number
}

/** Full moves counted as the opening for opening-error detection. */
export const OPENING_MOVES = 8

export interface ScanSettings {
  screenNodes: number
  verifyNodes: number
  /** Centipawns the user must be up before the blunder move counts as "winning". */
  winThreshold: number
  /** Centipawns (user point of view) the position must sink to after the blunder move. */
  flipThreshold: number
  /** How many recent games to look at. */
  limit: number
  timeClasses: TimeClass[]
}

export const DEFAULT_SETTINGS: ScanSettings = {
  screenNodes: 5000,
  verifyNodes: 50000,
  winThreshold: 150,
  flipThreshold: -150,
  limit: 500,
  timeClasses: ['blitz', 'rapid'],
}

export const MATE_SCORE = 30000

/** Collapses a mate score into centipawns so thresholds stay simple. */
export function evalToCp(e: Pick<PositionEval, 'cp' | 'mate'>): number {
  if (e.cp !== null && e.cp !== undefined) return e.cp
  if (e.mate !== null && e.mate !== undefined) {
    const sign = e.mate > 0 ? 1 : -1
    return sign * (MATE_SCORE - Math.abs(e.mate) * 100)
  }
  return 0
}

/**
 * Evaluations are always displayed from White's point of view: "+" means White is
 * better, "−" means Black is better. Stored evals are from the player's point of view.
 */
export function toWhitePov(cp: number, color: Color): number {
  return color === 'white' ? cp : -cp
}

export function formatCp(cp: number): string {
  if (Math.abs(cp) >= MATE_SCORE) {
    const plies = Math.max(1, Math.round((MATE_SCORE - Math.abs(cp)) / 100))
    const moves = Math.ceil(plies / 2)
    return `${cp > 0 ? '+' : '-'}M${moves}`
  }
  const pawns = cp / 100
  return `${pawns > 0 ? '+' : pawns < 0 ? '−' : ''}${Math.abs(pawns).toFixed(1)}`
}
