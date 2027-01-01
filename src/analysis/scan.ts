import { isPawnPlusOneEndgame, materialSignature } from './material'
import { parsePgn, uciToSan } from './pgn'
import {
  evalToCp,
  type Blunder,
  type Endgame,
  type GameRecord,
  type PositionEval,
  type ScanSettings,
  type AnalysisStamp,
} from './types'

export type Evaluator = (fen: string, nodes: number) => Promise<PositionEval>

export interface AnalyzeHooks {
  /** Called after every engine evaluation so the UI can show progress. */
  onPosition?: () => void
  /** Called before each move; should throw to abort. */
  check?: () => void
}

export interface GameAnalysis {
  blunders: Blunder[]
  endgames: Endgame[]
}

/**
 * Finds single-move blunders (winning -> losing in one move) and winning
 * "pawn + 1 piece" endgames that were lost, for one game.
 */
export async function analyzeGame(
  game: GameRecord,
  evaluate: Evaluator,
  settings: ScanSettings,
  hooks: AnalyzeHooks = {},
): Promise<GameAnalysis> {
  const parsed = parsePgn(game.pgn)
  const blunders: Blunder[] = []
  const endgames: Endgame[] = []
  const opponent = game.userColor === 'white' ? game.black : game.white
  const opponentRating = game.userColor === 'white' ? game.blackRating : game.whiteRating

  let endgameFen: string | null = null
  let endgamePly = -1
  let endgameCp = 0
  let endgameMaterial = ''

  for (let ply = 0; ply < parsed.moves.length; ply++) {
    hooks.check?.()
    const move = parsed.moves[ply]
    if (move.color !== game.userColor) continue

    const before = await evaluate(move.fenBefore, settings.screenNodes)
    hooks.onPosition?.()
    const cpUser = evalToCp(before)
    if (cpUser < settings.winThreshold) continue

    if (!endgameFen && isPawnPlusOneEndgame(move.fenBefore)) {
      endgameFen = move.fenBefore
      endgamePly = ply
      endgameCp = cpUser
      endgameMaterial = materialSignature(move.fenBefore)
    }

    // The engine's own top choice cannot be a blunder; skipping it saves an evaluation.
    if (!before.bestMove || before.bestMove === move.uci) continue

    const after = await evaluate(move.fenAfter, settings.screenNodes)
    hooks.onPosition?.()
    if (-evalToCp(after) > settings.flipThreshold) continue

    const deepBefore = await evaluate(move.fenBefore, settings.verifyNodes)
    const deepAfter = await evaluate(move.fenAfter, settings.verifyNodes)
    hooks.onPosition?.()
    hooks.onPosition?.()

    const cpBefore = evalToCp(deepBefore)
    const cpAfter = -evalToCp(deepAfter)
    if (cpBefore < settings.winThreshold || cpAfter > settings.flipThreshold) continue
    if (!deepBefore.bestMove || deepBefore.bestMove === move.uci) continue

    blunders.push({
      id: `${game.url}#${ply}`,
      username: game.username,
      gameUrl: game.url,
      ply,
      moveNumber: Math.floor(ply / 2) + 1,
      color: game.userColor,
      fenBefore: move.fenBefore,
      played: { uci: move.uci, san: move.san },
      best: { uci: deepBefore.bestMove, san: uciToSan(move.fenBefore, deepBefore.bestMove) },
      cpBefore,
      cpAfter,
      pv: (deepBefore.pv ?? '').split(' ').filter(Boolean),
      depthBefore: deepBefore.depth ?? 0,
      depthAfter: deepAfter.depth ?? 0,
      opponent,
      opponentRating,
      timeClass: game.timeClass,
      playedAt: game.endTime,
      result: game.userResult,
      attempts: 0,
      solved: 0,
    })
  }

  if (endgameFen && game.userResult === 'loss') {
    endgames.push({
      id: `${game.url}#endgame`,
      username: game.username,
      gameUrl: game.url,
      color: game.userColor,
      fen: endgameFen,
      ply: endgamePly,
      cp: endgameCp,
      material: endgameMaterial,
      opponent,
      opponentRating,
      timeClass: game.timeClass,
      playedAt: game.endTime,
      attempts: 0,
      converted: 0,
    })
  }

  return { blunders, endgames }
}

export function analysisStamp(engine: string, settings: ScanSettings, at = Date.now()): AnalysisStamp {
  return {
    engine,
    screenNodes: settings.screenNodes,
    verifyNodes: settings.verifyNodes,
    winThreshold: settings.winThreshold,
    flipThreshold: settings.flipThreshold,
    at,
  }
}

export interface StampDiff {
  field: 'engine' | 'screenNodes' | 'verifyNodes' | 'winThreshold' | 'flipThreshold'
  cached: string | number
  current: string | number
}

/** Lists what makes a stored analysis stale compared to the current settings. */
export function stampDiff(game: GameRecord, engine: string, settings: ScanSettings): StampDiff[] {
  const stamp = game.analyzed
  if (!stamp) return []
  const diffs: StampDiff[] = []
  if (stamp.engine !== engine) diffs.push({ field: 'engine', cached: stamp.engine, current: engine })
  if (stamp.screenNodes !== settings.screenNodes) {
    diffs.push({ field: 'screenNodes', cached: stamp.screenNodes, current: settings.screenNodes })
  }
  if (stamp.verifyNodes !== settings.verifyNodes) {
    diffs.push({ field: 'verifyNodes', cached: stamp.verifyNodes, current: settings.verifyNodes })
  }
  if (stamp.winThreshold !== settings.winThreshold) {
    diffs.push({ field: 'winThreshold', cached: stamp.winThreshold, current: settings.winThreshold })
  }
  if (stamp.flipThreshold !== settings.flipThreshold) {
    diffs.push({ field: 'flipThreshold', cached: stamp.flipThreshold, current: settings.flipThreshold })
  }
  return diffs
}

/** True when the game has never been analysed or the analysis settings changed since. */
export function needsAnalysis(game: GameRecord, engine: string, settings: ScanSettings): boolean {
  return !game.analyzed || stampDiff(game, engine, settings).length > 0
}
