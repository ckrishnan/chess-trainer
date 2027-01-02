import {
  deleteByPrefix,
  evalKey,
  getCachedEval,
  getAll,
  monthCache,
  putItem,
  putMany,
  saveCachedEvals,
} from './cache'
import { fetchRecentGames } from './chesscom'
import { ENGINE_ID, type StockfishEngine } from './engine'
import { analysisStamp, analyzeGame, needsAnalysis, type Evaluator } from './scan'
import type { Blunder, Endgame, GameRecord, OpeningError, PositionEval, ScanSettings } from './types'

export interface ScanProgress {
  phase: 'idle' | 'fetching' | 'analyzing' | 'done' | 'cancelled' | 'error'
  message?: string
  gamesFound: number
  gamesTotal: number
  gamesDone: number
  positions: number
  blunders: number
  endgames: number
  openingErrors: number
  startedAt?: number
  finishedAt?: number
}

export function emptyProgress(): ScanProgress {
  return {
    phase: 'idle',
    gamesFound: 0,
    gamesTotal: 0,
    gamesDone: 0,
    positions: 0,
    blunders: 0,
    endgames: 0,
    openingErrors: 0,
  }
}

class ScanCancelled extends Error {}

export interface CachedEvaluator {
  evaluate: Evaluator
  flush: () => Promise<void>
}

/** Engine evaluations memoised in memory and persisted per `fen|nodes`. */
export function createEvaluator(engine: StockfishEngine): CachedEvaluator {
  const memory = new Map<string, PositionEval>()
  let pending: [string, PositionEval][] = []
  let writes: Promise<void> = Promise.resolve()

  const flush = async () => {
    if (pending.length === 0) return
    const batch = pending
    pending = []
    writes = writes.then(() => saveCachedEvals(batch))
    await writes
  }

  const evaluate: Evaluator = async (fen, nodes) => {
    const key = evalKey(fen, nodes)
    const local = memory.get(key)
    if (local) return local
    const stored = await getCachedEval(fen, nodes)
    if (stored) {
      memory.set(key, stored)
      return stored
    }
    const analysis = await engine.analyze(fen, nodes)
    const result: PositionEval = {
      cp: analysis.cp,
      mate: analysis.mate,
      bestMove: analysis.bestMove ?? undefined,
      pv: analysis.pv ?? undefined,
      depth: analysis.depth ?? undefined,
      nodes: analysis.nodes ?? undefined,
    }
    if (!analysis.partial) {
      memory.set(key, result)
      pending.push([key, result])
      if (pending.length >= 150) await flush()
    }
    return result
  }

  return { evaluate, flush }
}

export interface ScanArgs {
  username: string
  settings: ScanSettings
  /** Resolved lazily so a scan with nothing new never loads the engine. */
  getEngine: () => Promise<StockfishEngine>
  onProgress: (progress: ScanProgress) => void
  signal: AbortSignal
}

/**
 * Fetches the newest games from chess.com and analyses every game that has not
 * been analysed with the current settings yet. Results land in IndexedDB game by
 * game, so a cancelled scan picks up where it stopped.
 */
export async function runScan(args: ScanArgs): Promise<ScanProgress> {
  const { username, settings, getEngine, onProgress, signal } = args
  let state: ScanProgress = { ...emptyProgress(), phase: 'fetching', startedAt: Date.now() }
  let lastEmit = 0

  const emit = (force = false) => {
    const now = Date.now()
    if (!force && now - lastEmit < 120) return
    lastEmit = now
    onProgress({ ...state })
  }

  const check = () => {
    if (signal.aborted) throw new ScanCancelled()
  }

  emit(true)

  try {
    const fetched = await fetchRecentGames(username, {
      limit: settings.limit,
      timeClasses: settings.timeClasses,
      signal,
      months: monthCache,
      onProgress: (found, months) => {
        state = {
          ...state,
          gamesFound: found,
          message: `${months} month${months === 1 ? '' : 's'} of games fetched`,
        }
        emit()
      },
    })
    check()

    const [storedGames, storedBlunders, storedEndgames, storedOpeningErrors] = await Promise.all([
      getAll<GameRecord>('games'),
      getAll<Blunder>('blunders'),
      getAll<Endgame>('endgames'),
      getAll<OpeningError>('openingErrors'),
    ])
    const gameMap = new Map(storedGames.map((game) => [game.url, game]))
    const blunderMap = new Map(storedBlunders.map((blunder) => [blunder.id, blunder]))
    const endgameMap = new Map(storedEndgames.map((endgame) => [endgame.id, endgame]))
    const openingErrorMap = new Map(storedOpeningErrors.map((error) => [error.id, error]))
    const owner = username.trim().toLowerCase()
    const ownedBlunders = () => [...blunderMap.values()].filter((b) => b.username === owner).length
    const ownedEndgames = () => [...endgameMap.values()].filter((e) => e.username === owner).length
    const ownedOpeningErrors = () => [...openingErrorMap.values()].filter((e) => e.username === owner).length

    // The API returns fresh game objects without our analysis stamp, so carry the
    // stored stamp over to keep rescans from re-analysing everything.
    const games = fetched.map((game) => {
      const stored = gameMap.get(game.url)
      return stored?.analyzed ? { ...game, analyzed: stored.analyzed } : game
    })
    const pending = games.filter((game) => needsAnalysis(game, ENGINE_ID, settings))
    state = {
      ...state,
      phase: 'analyzing',
      gamesTotal: pending.length,
      gamesDone: 0,
      blunders: ownedBlunders(),
      endgames: ownedEndgames(),
      openingErrors: ownedOpeningErrors(),
      message: pending.length === 0 ? 'Everything is already analysed' : undefined,
    }
    emit(true)

    let evaluator: CachedEvaluator | null = null
    const evaluate: Evaluator = async (fen, nodes) => {
      if (!evaluator) evaluator = createEvaluator(await getEngine())
      return evaluator.evaluate(fen, nodes)
    }

    for (const game of pending) {
      check()
      const { blunders, endgames, openingErrors } = await analyzeGame(game, evaluate, settings, {
        check,
        onPosition: () => {
          state.positions++
          emit()
        },
      })

      const keptBlunders = blunders.map((blunder) => {
        const existing = blunderMap.get(blunder.id)
        return existing
          ? { ...blunder, attempts: existing.attempts, solved: existing.solved, lastAt: existing.lastAt }
          : blunder
      })
      const keptEndgames = endgames.map((endgame) => {
        const existing = endgameMap.get(endgame.id)
        return existing
          ? { ...endgame, attempts: existing.attempts, converted: existing.converted, lastAt: existing.lastAt }
          : endgame
      })
      const keptOpeningErrors = openingErrors.map((error) => {
        const existing = openingErrorMap.get(error.id)
        return existing
          ? { ...error, attempts: existing.attempts, solved: existing.solved, lastAt: existing.lastAt }
          : error
      })

      await deleteByPrefix('blunders', `${game.url}#`)
      await deleteByPrefix('endgames', `${game.url}#`)
      await deleteByPrefix('openingErrors', `${game.url}#`)
      await putMany(
        'blunders',
        keptBlunders.map((blunder) => [blunder.id, blunder]),
      )
      await putMany(
        'endgames',
        keptEndgames.map((endgame) => [endgame.id, endgame]),
      )
      await putMany(
        'openingErrors',
        keptOpeningErrors.map((error) => [error.id, error]),
      )

      const analyzed: GameRecord = { ...game, analyzed: analysisStamp(ENGINE_ID, settings) }
      await putItem('games', analyzed.url, analyzed)
      gameMap.set(analyzed.url, analyzed)
      for (const blunder of keptBlunders) blunderMap.set(blunder.id, blunder)
      for (const endgame of keptEndgames) endgameMap.set(endgame.id, endgame)
      for (const error of keptOpeningErrors) openingErrorMap.set(error.id, error)

      state = {
        ...state,
        gamesDone: state.gamesDone + 1,
        blunders: ownedBlunders(),
        endgames: ownedEndgames(),
        openingErrors: ownedOpeningErrors(),
      }
      emit()
    }

    // The evaluator is created inside the closure above, so widen it back for the flush.
    const finish = evaluator as CachedEvaluator | null
    await finish?.flush()

    state = { ...state, phase: 'done', message: undefined, finishedAt: Date.now() }
  } catch (error) {
    if (error instanceof ScanCancelled || signal.aborted) {
      state = { ...state, phase: 'cancelled', message: 'Scan stopped', finishedAt: Date.now() }
    } else {
      state = {
        ...state,
        phase: 'error',
        message: error instanceof Error ? error.message : 'Scan failed',
        finishedAt: Date.now(),
      }
    }
  }

  emit(true)
  return state
}
