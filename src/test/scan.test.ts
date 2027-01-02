import { describe, expect, it } from 'vitest'
import { parsePgn } from '../analysis/pgn'
import { analysisStamp, analyzeGame, needsAnalysis, type Evaluator } from '../analysis/scan'
import { DEFAULT_SETTINGS, formatCp, toWhitePov, type GameRecord, type PositionEval } from '../analysis/types'

const BLUNDER_PGN = '[White "me"]\n[Black "rival"]\n[Result "0-1"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 0-1'
const ENDGAME_PGN =
  '[White "me"]\n[Black "rival"]\n[Result "0-1"]\n[SetUp "1"]\n[FEN "8/8/4k3/4p3/4P3/4K3/8/6R1 w - - 0 1"]\n\n1. Rg8 Ke7 2. Rd8 Ke6 3. Rb8 Kf7 4. Ke2 Ke7 0-1'
const OPENING_PGN = '[White "me"]\n[Black "rival"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 0-1'
const LONG_OPENING_PGN =
  '[White "me"]\n[Black "rival"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nd4 0-1'

function makeGame(pgn: string, overrides: Partial<GameRecord> = {}): GameRecord {
  return {
    username: 'me',
    url: 'https://www.chess.com/game/live/1',
    timeClass: 'blitz',
    timeControl: '300',
    rated: true,
    endTime: 1_700_000_000_000,
    userColor: 'white',
    userResult: 'loss',
    white: 'me',
    black: 'rival',
    whiteRating: 1200,
    blackRating: 1250,
    pgn,
    ...overrides,
  }
}

function tableEvaluator(table: Record<string, { cp: number; bestMove?: string }>): Evaluator {
  return async (fen): Promise<PositionEval> => {
    const entry = table[fen]
    return { cp: entry?.cp ?? 0, mate: null, bestMove: entry?.bestMove }
  }
}

function blunderTable(pgn: string, afterBlunderCp: number) {
  const parsed = parsePgn(pgn)
  return {
    [parsed.moves[0].fenBefore]: { cp: 200, bestMove: 'd2d4' },
    [parsed.moves[0].fenAfter]: { cp: 50 },
    [parsed.moves[2].fenBefore]: { cp: 400, bestMove: 'f1c4' },
    [parsed.moves[2].fenAfter]: { cp: afterBlunderCp },
    [parsed.moves[4].fenBefore]: { cp: 0 },
  }
}

describe('analyzeGame', () => {
  it('flags a winning position thrown away by one move', async () => {
    const game = makeGame(BLUNDER_PGN)
    const { blunders, endgames } = await analyzeGame(game, tableEvaluator(blunderTable(BLUNDER_PGN, 300)), DEFAULT_SETTINGS)

    expect(blunders).toHaveLength(1)
    expect(endgames).toHaveLength(0)
    const blunder = blunders[0]
    expect(blunder.id).toBe(`${game.url}#2`)
    expect(blunder.ply).toBe(2)
    expect(blunder.moveNumber).toBe(2)
    expect(blunder.color).toBe('white')
    expect(blunder.played).toEqual({ uci: 'd1h5', san: 'Qh5' })
    expect(blunder.best).toEqual({ uci: 'f1c4', san: 'Bc4' })
    expect(blunder.cpBefore).toBe(400)
    expect(blunder.cpAfter).toBe(-300)
    expect(blunder.username).toBe('me')
    expect(blunder.opponent).toBe('rival')
    expect(blunder.opponentRating).toBe(1250)
    expect(blunder.result).toBe('loss')
  })

  it('ignores a move that only drops the advantage a little', async () => {
    const game = makeGame(BLUNDER_PGN)
    const { blunders } = await analyzeGame(game, tableEvaluator(blunderTable(BLUNDER_PGN, 50)), DEFAULT_SETTINGS)
    expect(blunders).toHaveLength(0)
  })

  it('only ever evaluates the user’s own moves and the positions they lead to', async () => {
    const game = makeGame(BLUNDER_PGN)
    const seen = new Set<string>()
    const table = blunderTable(BLUNDER_PGN, 300)
    const evaluate: Evaluator = async (fen, nodes) => {
      seen.add(fen)
      return tableEvaluator(table)(fen, nodes)
    }
    await analyzeGame(game, evaluate, DEFAULT_SETTINGS)
    const parsed = parsePgn(BLUNDER_PGN)
    const userMoves = parsed.moves.filter((move) => move.color === 'white')
    const allowed = new Set([...userMoves.map((m) => m.fenBefore), ...userMoves.map((m) => m.fenAfter)])
    for (const fen of seen) expect(allowed.has(fen)).toBe(true)
  })

  it('flags a winning pawn-and-piece endgame that was lost', async () => {
    const game = makeGame(ENDGAME_PGN)
    const parsed = parsePgn(ENDGAME_PGN)
    const table: Record<string, { cp: number; bestMove?: string }> = { [parsed.moves[0].fenBefore]: { cp: 300, bestMove: 'g1g8' } }
    const { endgames } = await analyzeGame(game, tableEvaluator(table), DEFAULT_SETTINGS)

    expect(endgames).toHaveLength(1)
    expect(endgames[0].fen).toBe(parsed.moves[0].fenBefore)
    expect(endgames[0].material).toBe('KRP vs KP')
    expect(endgames[0].username).toBe('me')
    expect(endgames[0].color).toBe('white')
    expect(endgames[0].ply).toBe(0)
  })

  it('does not flag an endgame when the game was not lost', async () => {
    const game = makeGame(ENDGAME_PGN, { userResult: 'win' })
    const parsed = parsePgn(ENDGAME_PGN)
    const table = { [parsed.moves[0].fenBefore]: { cp: 300, bestMove: 'g1g8' } }
    const { endgames } = await analyzeGame(game, tableEvaluator(table), DEFAULT_SETTINGS)
    expect(endgames).toHaveLength(0)
  })

  it('handles black’s blunders from black’s point of view', async () => {
    const game = makeGame(BLUNDER_PGN, { userColor: 'black', white: 'rival', black: 'me' })
    const parsed = parsePgn(BLUNDER_PGN)
    const table: Record<string, { cp: number; bestMove?: string }> = {
      [parsed.moves[1].fenBefore]: { cp: 350, bestMove: 'b8c6' },
      [parsed.moves[1].fenAfter]: { cp: 500 },
      [parsed.moves[3].fenBefore]: { cp: 0 },
      [parsed.moves[5].fenBefore]: { cp: 0 },
    }
    const { blunders } = await analyzeGame(game, tableEvaluator(table), DEFAULT_SETTINGS)
    expect(blunders).toHaveLength(1)
    expect(blunders[0].color).toBe('black')
    expect(blunders[0].ply).toBe(1)
  })
})

describe('analyzeGame opening errors', () => {
  it('flags an opening advantage thrown away inside the first 8 moves', async () => {
    const game = makeGame(OPENING_PGN, { eco: 'https://www.chess.com/openings/Italian-Game-Giuoco-Piano' })
    const parsed = parsePgn(OPENING_PGN)
    const table: Record<string, { cp: number; bestMove?: string }> = {
      [parsed.moves[0].fenBefore]: { cp: 0 },
      [parsed.moves[2].fenBefore]: { cp: 200, bestMove: 'f1c4' },
      [parsed.moves[2].fenAfter]: { cp: 20 },
      [parsed.moves[4].fenBefore]: { cp: 0 },
    }
    const { blunders, openingErrors } = await analyzeGame(game, tableEvaluator(table), DEFAULT_SETTINGS)

    expect(blunders).toHaveLength(0)
    expect(openingErrors).toHaveLength(1)
    const error = openingErrors[0]
    expect(error.id).toBe(`${game.url}#opening`)
    expect(error.fen).toBe(parsed.moves[2].fenBefore)
    expect(error.ply).toBe(2)
    expect(error.moveNumber).toBe(2)
    expect(error.cp).toBe(200)
    expect(error.cpAfter).toBe(-20)
    expect(error.played).toEqual({ uci: 'g1f3', san: 'Nf3' })
    expect(error.best).toEqual({ uci: 'f1c4', san: 'Bc4' })
    expect(error.line).toBe('1. e4 e5')
    expect(error.opening).toBe('Italian Game Giuoco Piano')
    expect(error.color).toBe('white')
    expect(error.opponent).toBe('rival')
  })

  it('does not flag when the advantage is kept', async () => {
    const game = makeGame(OPENING_PGN)
    const parsed = parsePgn(OPENING_PGN)
    const table: Record<string, { cp: number; bestMove?: string }> = {
      [parsed.moves[0].fenBefore]: { cp: 0 },
      [parsed.moves[2].fenBefore]: { cp: 200, bestMove: 'f1c4' },
      [parsed.moves[2].fenAfter]: { cp: -100 },
      [parsed.moves[4].fenBefore]: { cp: 0 },
    }
    const { openingErrors } = await analyzeGame(game, tableEvaluator(table), DEFAULT_SETTINGS)
    expect(openingErrors).toHaveLength(0)
  })

  it('does not flag mistakes after move 8', async () => {
    const game = makeGame(LONG_OPENING_PGN)
    const parsed = parsePgn(LONG_OPENING_PGN)
    const table: Record<string, { cp: number; bestMove?: string }> = {
      [parsed.moves[16].fenBefore]: { cp: 200, bestMove: 'd2d4' },
      [parsed.moves[16].fenAfter]: { cp: 0 },
    }
    const { openingErrors } = await analyzeGame(game, tableEvaluator(table), DEFAULT_SETTINGS)
    expect(openingErrors).toHaveLength(0)
  })

  it('tracks black opening errors from black’s point of view', async () => {
    const game = makeGame(OPENING_PGN, { userColor: 'black', white: 'rival', black: 'me' })
    const parsed = parsePgn(OPENING_PGN)
    const table: Record<string, { cp: number; bestMove?: string }> = {
      [parsed.moves[1].fenBefore]: { cp: 200, bestMove: 'b8c6' },
      [parsed.moves[1].fenAfter]: { cp: 0 },
      [parsed.moves[3].fenBefore]: { cp: 0 },
      [parsed.moves[5].fenBefore]: { cp: 0 },
    }
    const { openingErrors } = await analyzeGame(game, tableEvaluator(table), DEFAULT_SETTINGS)
    expect(openingErrors).toHaveLength(1)
    expect(openingErrors[0].color).toBe('black')
    expect(openingErrors[0].ply).toBe(1)
    expect(openingErrors[0].played).toEqual({ uci: 'e7e5', san: 'e5' })
  })
})

describe('evaluation display', () => {
  it('always reads from White’s point of view', () => {
    // A 2.5 advantage for Black is shown as −2.5, for White as +2.5.
    expect(formatCp(toWhitePov(250, 'black'))).toBe('−2.5')
    expect(formatCp(toWhitePov(250, 'white'))).toBe('+2.5')
    expect(toWhitePov(-150, 'black')).toBe(150)
  })
})

describe('needsAnalysis', () => {
  it('re-runs when the engine or thresholds change', () => {
    const game = makeGame(BLUNDER_PGN, { analyzed: analysisStamp('sf', DEFAULT_SETTINGS, 1) })
    expect(needsAnalysis(game, 'sf', DEFAULT_SETTINGS)).toBe(false)
    expect(needsAnalysis(game, 'other-engine', DEFAULT_SETTINGS)).toBe(true)
    expect(needsAnalysis(game, 'sf', { ...DEFAULT_SETTINGS, winThreshold: 300 })).toBe(true)
    expect(needsAnalysis(game, 'sf', { ...DEFAULT_SETTINGS, verifyNodes: 100000 })).toBe(true)
    expect(needsAnalysis(makeGame(BLUNDER_PGN), 'sf', DEFAULT_SETTINGS)).toBe(true)
  })

  it('re-runs analysis made before opening errors were detected', () => {
    const oldStamp = { ...analysisStamp('sf', DEFAULT_SETTINGS, 1), version: undefined }
    const game = makeGame(BLUNDER_PGN, { analyzed: oldStamp })
    expect(needsAnalysis(game, 'sf', DEFAULT_SETTINGS)).toBe(true)
  })
})
