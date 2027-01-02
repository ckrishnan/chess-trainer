import { useSyncExternalStore } from 'react'
import { emptyProgress, type ScanProgress } from '../analysis/scanner'
import {
  DEFAULT_SETTINGS,
  type Blunder,
  type Endgame,
  type GameRecord,
  type OpeningError,
  type ScanSettings,
} from '../analysis/types'

export interface AppState {
  ready: boolean
  username: string | null
  settings: ScanSettings
  /** Elo last picked in the endgame trainer. */
  trainerElo: number
  games: GameRecord[]
  blunders: Blunder[]
  endgames: Endgame[]
  openingErrors: OpeningError[]
  scan: ScanProgress
  engine: 'idle' | 'loading' | 'ready' | 'error'
  engineError?: string
}

const PREFS_KEY = 'chess-blunder-tracker/prefs'

/** The family pool: offered as quick picks, any other chess.com name can still be typed. */
export const FAMILY_USERNAMES = ['Wildcats98', 'thanos_is_a_fatty', 'PowerBoyK']

interface Prefs {
  username: string | null
  settings: ScanSettings
  trainerElo: number
}

export function readPrefs(): Prefs {
  const fallback: Prefs = { username: null, settings: DEFAULT_SETTINGS, trainerElo: 1400 }
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<Prefs>
    return {
      username: typeof parsed.username === 'string' ? parsed.username : null,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      trainerElo: typeof parsed.trainerElo === 'number' ? parsed.trainerElo : 1400,
    }
  } catch {
    return fallback
  }
}

export function writePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // Private mode or full quota: preferences simply do not survive a reload.
  }
}

let state: AppState = {
  ready: false,
  username: null,
  settings: DEFAULT_SETTINGS,
  trainerElo: 1400,
  games: [],
  blunders: [],
  endgames: [],
  openingErrors: [],
  scan: emptyProgress(),
  engine: 'idle',
}

const listeners = new Set<() => void>()

export function getState(): AppState {
  return state
}

export function setState(patch: Partial<AppState>): void {
  state = { ...state, ...patch }
  for (const listener of listeners) listener()
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, getState, getState)
}
