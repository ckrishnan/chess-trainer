import { clearAllData, exportCache, getAll, importCache, putItem, type ImportSummary } from '../analysis/cache'
import { ENGINE_ID, StockfishEngine } from '../analysis/engine'
import { needsAnalysis, stampDiff, type StampDiff } from '../analysis/scan'
import { runScan, type ScanProgress } from '../analysis/scanner'
import type { Blunder, Endgame, GameRecord, OpeningError, ScanSettings } from '../analysis/types'
import { getState, readPrefs, setState, writePrefs } from './store'

let enginePromise: Promise<StockfishEngine> | null = null
let activeEngine: StockfishEngine | null = null
let scanController: AbortController | null = null

export function getEngine(): Promise<StockfishEngine> {
  if (!enginePromise) {
    setState({ engine: 'loading', engineError: undefined })
    enginePromise = (async () => {
      const engine = new StockfishEngine()
      await engine.ready()
      activeEngine = engine
      setState({ engine: 'ready' })
      return engine
    })().catch((error: unknown) => {
      enginePromise = null
      setState({ engine: 'error', engineError: error instanceof Error ? error.message : 'Engine failed to load' })
      throw error
    })
  }
  return enginePromise
}

const byDateDesc = <T extends { playedAt: number }>(items: T[]) =>
  [...items].sort((a, b) => b.playedAt - a.playedAt)

/** Loads the stored analysis for whichever user is currently selected. */
export async function reloadData(): Promise<void> {
  const username = getState().username
  const [games, blunders, endgames, openingErrors] = await Promise.all([
    getAll<GameRecord>('games'),
    getAll<Blunder>('blunders'),
    getAll<Endgame>('endgames'),
    getAll<OpeningError>('openingErrors'),
  ])
  setState({
    games: games.filter((game) => game.username === username).sort((a, b) => b.endTime - a.endTime),
    blunders: byDateDesc(blunders.filter((blunder) => blunder.username === username)),
    endgames: byDateDesc(endgames.filter((endgame) => endgame.username === username)),
    openingErrors: byDateDesc(openingErrors.filter((error) => error.username === username)),
  })
}

export async function initApp(): Promise<void> {
  const prefs = readPrefs()
  setState({ username: prefs.username, settings: prefs.settings, trainerElo: prefs.trainerElo })
  await reloadData()
  setState({ ready: true })
}

export async function setUsername(username: string): Promise<void> {
  const trimmed = username.trim().toLowerCase()
  setState({ username: trimmed || null })
  writePrefs({ ...readPrefs(), username: trimmed || null })
  await reloadData()
}

export function updateSettings(patch: Partial<ScanSettings>): void {
  const settings = { ...getState().settings, ...patch }
  setState({ settings })
  writePrefs({ ...readPrefs(), settings })
}

export function setTrainerElo(elo: number): void {
  setState({ trainerElo: elo })
  writePrefs({ ...readPrefs(), trainerElo: elo })
}

export function pendingGames(state = getState()): GameRecord[] {
  return state.games.filter((game) => needsAnalysis(game, ENGINE_ID, state.settings))
}

export interface PendingSummary {
  /** Games that have no analysis on this device at all. */
  fresh: number
  /** Games whose stored analysis was made with different settings. */
  stale: number
  diffs: StampDiff[]
}

/** Explains why a scan would do work, so the UI can say it before the user presses the button. */
export function pendingSummary(state = getState()): PendingSummary {
  const pending = pendingGames(state)
  const fresh = pending.filter((game) => !game.analyzed).length
  const stale = pending.length - fresh
  const sample = pending.find((game) => game.analyzed)
  return { fresh, stale, diffs: sample ? stampDiff(sample, ENGINE_ID, state.settings) : [] }
}

/** Adopts the settings the cached analysis was produced with, so nothing has to be re-analysed. */
export function adoptCachedSettings(): void {
  const { games } = getState()
  const withStamp = games.find((game) => game.analyzed)
  if (!withStamp?.analyzed) return
  const { screenNodes, verifyNodes, winThreshold, flipThreshold } = withStamp.analyzed
  updateSettings({ screenNodes, verifyNodes, winThreshold, flipThreshold })
}

export async function startScan(): Promise<void> {
  const { username, settings, scan } = getState()
  if (!username) return
  if (scan.phase === 'fetching' || scan.phase === 'analyzing') return
  const controller = new AbortController()
  scanController = controller
  setState({ scan: { ...scan, phase: 'fetching', message: 'Starting…', error: undefined } as ScanProgress })
  try {
    const finalProgress = await runScan({
      username,
      settings,
      getEngine,
      signal: controller.signal,
      onProgress: (progress) => setState({ scan: progress }),
    })
    setState({ scan: finalProgress })
  } catch (error) {
    setState({
      scan: {
        ...getState().scan,
        phase: 'error',
        message: error instanceof Error ? error.message : 'Could not start the engine',
      },
    })
  } finally {
    scanController = null
    await reloadData()
  }
}

export function cancelScan(): void {
  scanController?.abort()
  activeEngine?.stop()
}

export async function recordBlunderResult(id: string, solved: boolean): Promise<void> {
  const blunder = getState().blunders.find((item) => item.id === id)
  if (!blunder) return
  const updated: Blunder = {
    ...blunder,
    attempts: blunder.attempts + 1,
    solved: blunder.solved + (solved ? 1 : 0),
    lastAt: Date.now(),
  }
  setState({ blunders: getState().blunders.map((item) => (item.id === id ? updated : item)) })
  await putItem('blunders', id, updated)
}

export async function recordEndgameResult(id: string, converted: boolean): Promise<void> {
  const endgame = getState().endgames.find((item) => item.id === id)
  if (!endgame) return
  const updated: Endgame = {
    ...endgame,
    attempts: endgame.attempts + 1,
    converted: endgame.converted + (converted ? 1 : 0),
    lastAt: Date.now(),
  }
  setState({ endgames: getState().endgames.map((item) => (item.id === id ? updated : item)) })
  await putItem('endgames', id, updated)
}

export async function recordOpeningResult(id: string, solved: boolean): Promise<void> {
  const error = getState().openingErrors.find((item) => item.id === id)
  if (!error) return
  const updated: OpeningError = {
    ...error,
    attempts: error.attempts + 1,
    solved: error.solved + (solved ? 1 : 0),
    lastAt: Date.now(),
  }
  setState({ openingErrors: getState().openingErrors.map((item) => (item.id === id ? updated : item)) })
  await putItem('openingErrors', id, updated)
}

export async function exportData(): Promise<void> {
  const { username, settings } = getState()
  const data = await exportCache(username, settings)
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `chess-blunder-cache-${new Date().toISOString().slice(0, 10)}.json`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export async function importData(file: File): Promise<void> {
  const text = await file.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('That file is not valid JSON')
  }
  await importCache(parsed)
  await reloadData()
}

/** Pulls the pre-analysed family cache that ships with the app (built on a laptop). */
export async function importSeed(): Promise<ImportSummary> {
  const response = await fetch(`${import.meta.env.BASE_URL}seed/family-cache.json`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`No pre-analysed cache is published (HTTP ${response.status})`)
  const summary = await importCache(await response.json())
  await reloadData()
  return summary
}

export async function resetData(): Promise<void> {
  await clearAllData()
  await reloadData()
}
