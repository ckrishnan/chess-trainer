import type { CachedMonth, MonthCache } from './chesscom'
import type { Blunder, Endgame, GameRecord, OpeningError, PositionEval, ScanSettings } from './types'

const DB_NAME = 'chess-blunder-tracker'
const DB_VERSION = 2

export type StoreName = 'meta' | 'games' | 'blunders' | 'endgames' | 'openingErrors' | 'evals' | 'months'
const STORES: StoreName[] = ['meta', 'games', 'blunders', 'endgames', 'openingErrors', 'evals', 'months']

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name)
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('Could not open local storage'))
    })
  }
  return dbPromise
}

async function withStore<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  run: (objectStore: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T> {
  const db = await openDb()
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(store, mode)
    const objectStore = transaction.objectStore(store)
    const request = run(objectStore)
    transaction.oncomplete = () => resolve(request ? request.result : (undefined as T))
    transaction.onerror = () => reject(transaction.error ?? new Error(`Storage error in ${store}`))
    transaction.onabort = () => reject(transaction.error ?? new Error(`Storage error in ${store}`))
  })
}

export function getItem<T>(store: StoreName, key: string): Promise<T | undefined> {
  return withStore<T | undefined>(store, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>)
}

export function getAll<T>(store: StoreName): Promise<T[]> {
  return withStore<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>)
}

export function putItem<T>(store: StoreName, key: string, value: T): Promise<void> {
  return withStore<void>(store, 'readwrite', (s) => {
    s.put(value, key)
  })
}

export function putMany<T>(store: StoreName, entries: [string, T][]): Promise<void> {
  if (entries.length === 0) return Promise.resolve()
  return withStore<void>(store, 'readwrite', (s) => {
    for (const [key, value] of entries) s.put(value, key)
  })
}

export function clearStore(store: StoreName): Promise<void> {
  return withStore<void>(store, 'readwrite', (s) => {
    s.clear()
  })
}

/** Deletes every key starting with `prefix`, e.g. all blunders of one game. */
export async function deleteByPrefix(store: StoreName, prefix: string): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(store, 'readwrite')
    const objectStore = transaction.objectStore(store)
    const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`)
    const cursorRequest = objectStore.openCursor(range)
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result
      if (cursor) {
        objectStore.delete(cursor.key)
        cursor.continue()
      }
    }
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error(`Storage error in ${store}`))
  })
}

export function deleteItem(store: StoreName, key: string): Promise<void> {
  return withStore<void>(store, 'readwrite', (s) => {
    s.delete(key)
  })
}

export const evalKey = (fen: string, nodes: number) => `${fen}|${nodes}`

export const monthCache: MonthCache = {
  get: (url) => getItem<CachedMonth>('months', url),
  put: (url, value) => putItem('months', url, value),
}

export async function getCachedEval(fen: string, nodes: number): Promise<PositionEval | undefined> {
  return getItem<PositionEval>('evals', evalKey(fen, nodes))
}

export async function saveCachedEvals(entries: [string, PositionEval][]): Promise<void> {
  return putMany('evals', entries)
}

export interface CacheFile {
  schema: 1
  app: 'chess-blunder-tracker'
  exportedAt: number
  username: string | null
  settings: ScanSettings
  games: GameRecord[]
  blunders: Blunder[]
  endgames: Endgame[]
  openingErrors: OpeningError[]
}

export async function exportCache(username: string | null, settings: ScanSettings): Promise<CacheFile> {
  const [games, blunders, endgames, openingErrors] = await Promise.all([
    getAll<GameRecord>('games'),
    getAll<Blunder>('blunders'),
    getAll<Endgame>('endgames'),
    getAll<OpeningError>('openingErrors'),
  ])
  return {
    schema: 1,
    app: 'chess-blunder-tracker',
    exportedAt: Date.now(),
    username,
    settings,
    games,
    blunders,
    endgames,
    openingErrors,
  }
}

export interface ImportSummary {
  games: number
  blunders: number
  endgames: number
  openingErrors: number
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function looksLikeBlunder(value: unknown): value is Blunder {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.username === 'string' &&
    typeof value.fenBefore === 'string' &&
    typeof value.gameUrl === 'string' &&
    isObject(value.best) &&
    isObject(value.played)
  )
}

function looksLikeEndgame(value: unknown): value is Endgame {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.username === 'string' &&
    typeof value.fen === 'string' &&
    typeof value.gameUrl === 'string'
  )
}

function looksLikeOpeningError(value: unknown): value is OpeningError {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.username === 'string' &&
    typeof value.fen === 'string' &&
    typeof value.gameUrl === 'string'
  )
}

function looksLikeGame(value: unknown): value is GameRecord {
  return (
    isObject(value) &&
    typeof value.username === 'string' &&
    typeof value.url === 'string' &&
    typeof value.pgn === 'string'
  )
}

/** Merges another device's cache file into the local database. Drill progress wins when both sides have it. */
export async function importCache(data: unknown): Promise<ImportSummary> {
  if (!isObject(data) || data.app !== 'chess-blunder-tracker' || data.schema !== 1) {
    throw new Error('That file was not exported by this app')
  }
  const incomingGames = Array.isArray(data.games) ? data.games.filter(looksLikeGame) : []
  const incomingBlunders = Array.isArray(data.blunders) ? data.blunders.filter(looksLikeBlunder) : []
  const incomingEndgames = Array.isArray(data.endgames) ? data.endgames.filter(looksLikeEndgame) : []
  const incomingOpeningErrors = Array.isArray(data.openingErrors)
    ? data.openingErrors.filter(looksLikeOpeningError)
    : []

  const [games, blunders, endgames, openingErrors] = await Promise.all([
    getAll<GameRecord>('games'),
    getAll<Blunder>('blunders'),
    getAll<Endgame>('endgames'),
    getAll<OpeningError>('openingErrors'),
  ])

  const gameMap = new Map(games.map((g) => [g.url, g]))
  for (const game of incomingGames) {
    const existing = gameMap.get(game.url)
    if (!existing || (game.analyzed?.at ?? 0) > (existing.analyzed?.at ?? 0)) gameMap.set(game.url, game)
  }

  const blunderMap = new Map(blunders.map((b) => [b.id, b]))
  for (const blunder of incomingBlunders) {
    const existing = blunderMap.get(blunder.id)
    if (!existing) {
      blunderMap.set(blunder.id, blunder)
      continue
    }
    blunderMap.set(blunder.id, {
      ...blunder,
      attempts: Math.max(existing.attempts ?? 0, blunder.attempts ?? 0),
      solved: Math.max(existing.solved ?? 0, blunder.solved ?? 0),
      lastAt: Math.max(existing.lastAt ?? 0, blunder.lastAt ?? 0),
    })
  }

  const endgameMap = new Map(endgames.map((e) => [e.id, e]))
  for (const endgame of incomingEndgames) {
    const existing = endgameMap.get(endgame.id)
    if (!existing) {
      endgameMap.set(endgame.id, endgame)
      continue
    }
    endgameMap.set(endgame.id, {
      ...endgame,
      attempts: Math.max(existing.attempts ?? 0, endgame.attempts ?? 0),
      converted: Math.max(existing.converted ?? 0, endgame.converted ?? 0),
      lastAt: Math.max(existing.lastAt ?? 0, endgame.lastAt ?? 0),
    })
  }

  const openingErrorMap = new Map(openingErrors.map((error) => [error.id, error]))
  for (const error of incomingOpeningErrors) {
    const existing = openingErrorMap.get(error.id)
    if (!existing) {
      openingErrorMap.set(error.id, error)
      continue
    }
    openingErrorMap.set(error.id, {
      ...error,
      attempts: Math.max(existing.attempts ?? 0, error.attempts ?? 0),
      solved: Math.max(existing.solved ?? 0, error.solved ?? 0),
      lastAt: Math.max(existing.lastAt ?? 0, error.lastAt ?? 0),
    })
  }

  await Promise.all([
    putMany('games', [...gameMap].map(([key, value]) => [key, value])),
    putMany('blunders', [...blunderMap].map(([key, value]) => [key, value])),
    putMany('endgames', [...endgameMap].map(([key, value]) => [key, value])),
    putMany('openingErrors', [...openingErrorMap].map(([key, value]) => [key, value])),
  ])

  return {
    games: incomingGames.length,
    blunders: incomingBlunders.length,
    endgames: incomingEndgames.length,
    openingErrors: incomingOpeningErrors.length,
  }
}

export async function clearAllData(): Promise<void> {
  await Promise.all(STORES.filter((s) => s !== 'meta').map((store) => clearStore(store)))
}
