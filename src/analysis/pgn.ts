import { Chess } from 'chess.js'
import type { Color } from './types'

export interface MoveInfo {
  san: string
  /** from + to + promotion, e.g. "e7e8q" */
  uci: string
  color: Color
  fenBefore: string
  fenAfter: string
}

export interface ParsedGame {
  headers: Record<string, string>
  moves: MoveInfo[]
  /** Result from the PGN: "1-0", "0-1", "1/2-1/2" or "*". */
  result: string
}

export function parsePgn(pgn: string): ParsedGame {
  const chess = new Chess()
  chess.loadPgn(pgn, { strict: false })
  const raw = chess.header() as Record<string, string | null>
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (value !== null && value !== undefined) headers[key] = value
  }
  const moves = chess.history({ verbose: true }).map((move) => ({
    san: move.san,
    uci: `${move.from}${move.to}${move.promotion ?? ''}`,
    color: move.color === 'w' ? ('white' as Color) : ('black' as Color),
    fenBefore: move.before,
    fenAfter: move.after,
  }))
  return { headers, moves, result: headers.Result ?? '*' }
}

/** Plays a UCI move on a FEN and returns the resulting position, or null if illegal. */
export function playUci(fen: string, uci: string): { fen: string; san: string } | null {
  const chess = new Chess(fen)
  try {
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.slice(4, 5) || undefined,
    })
    if (!move) return null
    return { fen: chess.fen(), san: move.san }
  } catch {
    return null
  }
}

export interface LinePosition {
  fen: string
  /** The move that led to this position; null for the starting position. */
  san: string | null
}

/** Walks a UCI principal variation, stopping at the first move that does not fit. */
export function buildLine(fen: string, pv: string[]): LinePosition[] {
  const line: LinePosition[] = [{ fen, san: null }]
  let current = fen
  for (const uci of pv) {
    const next = playUci(current, uci)
    if (!next) break
    line.push({ fen: next.fen, san: next.san })
    current = next.fen
  }
  return line
}

/** Move-number labels ("35.", "36...") for the moves of a line starting at `fen`. */
export function moveLabels(fen: string, count: number): string[] {
  const parts = fen.split(' ')
  let number = Number(parts[5] ?? 1)
  let whiteToMove = parts[1] !== 'b'
  const labels: string[] = []
  for (let i = 0; i < count; i++) {
    if (whiteToMove) labels.push(`${number}.`)
    else labels.push(i === 0 ? `${number}...` : '')
    if (!whiteToMove) number++
    whiteToMove = !whiteToMove
  }
  return labels
}

/** Joins SAN moves into a numbered line, e.g. "1. e4 e5 2. Nf3". */
export function formatLine(fen: string, moves: string[]): string {
  const labels = moveLabels(fen, moves.length)
  return moves.map((san, i) => (labels[i] ? `${labels[i]} ${san}` : san)).join(' ')
}

/** SAN of a UCI move in a position; falls back to the UCI string if it is illegal. */
export function uciToSan(fen: string, uci: string): string {
  return playUci(fen, uci)?.san ?? uci
}
