import type { Color, GameRecord, GameResult, TimeClass } from './types'

const API = 'https://api.chess.com/pub'
const MAX_MONTHS = 60
const MONTH_MAX_AGE_MS = 24 * 60 * 60 * 1000

export interface ChessComGame {
  url?: string
  pgn?: string
  time_class?: string
  time_control?: string
  rated?: boolean
  rules?: string
  end_time?: number
  eco?: string
  uuid?: string
  white?: { username?: string; rating?: number; result?: string }
  black?: { username?: string; rating?: number; result?: string }
}

export interface CachedMonth {
  fetchedAt: number
  games: ChessComGame[]
}

export interface MonthCache {
  get(url: string): Promise<CachedMonth | undefined>
  put(url: string, value: CachedMonth): Promise<void>
}

export class ChessComError extends Error {}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let lastError: unknown = null
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(400 * attempt)
    try {
      const response = await fetch(url, { signal, headers: { Accept: 'application/json' } })
      if (response.ok) return (await response.json()) as T
      if (response.status === 404) throw new ChessComError('chess.com user not found')
      if (response.status === 429) {
        lastError = new ChessComError('chess.com is rate limiting requests, try again in a minute')
        continue
      }
      lastError = new ChessComError(`chess.com answered ${response.status}`)
      if (response.status < 500) break
    } catch (error) {
      if (error instanceof ChessComError) throw error
      if ((error as Error)?.name === 'AbortError') throw error
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new ChessComError('Could not reach chess.com')
}

export async function fetchArchives(username: string, signal?: AbortSignal): Promise<string[]> {
  const name = username.trim().toLowerCase()
  if (!/^[a-z0-9_-]{2,40}$/.test(name)) throw new ChessComError('That does not look like a chess.com username')
  const data = await getJson<{ archives?: string[] }>(`${API}/player/${name}/games/archives`, signal)
  const archives = data.archives ?? []
  if (archives.length === 0) throw new ChessComError('No games found for that chess.com user')
  return archives
}

const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'])

function toRecord(game: ChessComGame, username: string): GameRecord | null {
  if (!game.url || !game.pgn) return null
  if (game.rules && game.rules !== 'chess') return null
  const name = username.toLowerCase()
  const white = game.white?.username?.toLowerCase() === name
  const black = game.black?.username?.toLowerCase() === name
  if (white === black) return null
  const mine = white ? game.white : game.black
  const rawResult = (mine?.result ?? '').toLowerCase()
  const userResult: GameResult = rawResult === 'win' ? 'win' : DRAWS.has(rawResult) ? 'draw' : 'loss'
  const userColor: Color = white ? 'white' : 'black'
  return {
    username: name,
    url: game.url,
    timeClass: (game.time_class ?? 'rapid') as TimeClass,
    timeControl: game.time_control ?? '',
    rated: game.rated ?? false,
    endTime: (game.end_time ?? 0) * 1000,
    userColor,
    userResult,
    white: game.white?.username ?? 'white',
    black: game.black?.username ?? 'black',
    whiteRating: game.white?.rating,
    blackRating: game.black?.rating,
    eco: game.eco,
    pgn: game.pgn,
  }
}

export interface FetchGamesOptions {
  limit: number
  timeClasses: TimeClass[]
  signal?: AbortSignal
  months?: MonthCache
  onProgress?: (found: number, monthsFetched: number) => void
}

/**
 * Walks the monthly archives from newest to oldest until `limit` games matching
 * the requested time classes have been collected.
 */
export async function fetchRecentGames(username: string, options: FetchGamesOptions): Promise<GameRecord[]> {
  const archives = await fetchArchives(username, options.signal)
  const collected = new Map<string, GameRecord>()
  let monthsFetched = 0
  const newestIndex = archives.length - 1

  for (let index = newestIndex; index >= 0 && index >= newestIndex - MAX_MONTHS; index--) {
    const monthUrl = archives[index]
    const cached = await options.months?.get(monthUrl)
    const isNewest = index === newestIndex
    const fresh = cached && !isNewest && Date.now() - cached.fetchedAt < MONTH_MAX_AGE_MS
    let games: ChessComGame[]
    if (fresh) {
      games = cached.games
    } else {
      const data = await getJson<{ games?: ChessComGame[] }>(monthUrl, options.signal)
      games = data.games ?? []
      await options.months?.put(monthUrl, { fetchedAt: Date.now(), games })
      if (index !== newestIndex) await sleep(120)
    }
    monthsFetched++
    for (const game of games) {
      if (!options.timeClasses.includes(game.time_class as TimeClass)) continue
      const record = toRecord(game, username)
      if (record) collected.set(record.url, record)
    }
    options.onProgress?.(collected.size, monthsFetched)
    if (collected.size >= options.limit) break
  }

  return [...collected.values()].sort((a, b) => b.endTime - a.endTime).slice(0, options.limit)
}
