import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearAllData, exportCache, getAll, importCache, putItem } from '../analysis/cache'
import { DEFAULT_SETTINGS, type Blunder, type Endgame, type GameRecord, type OpeningError } from '../analysis/types'

const game: GameRecord = {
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
  pgn: '1. e4 e5 0-1',
}

const blunder: Blunder = {
  id: `${game.url}#2`,
  username: 'me',
  gameUrl: game.url,
  ply: 2,
  moveNumber: 2,
  color: 'white',
  fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
  played: { uci: 'd1h5', san: 'Qh5' },
  best: { uci: 'f1c4', san: 'Bc4' },
  cpBefore: 400,
  cpAfter: -300,
  pv: ['f1c4', 'g8f6'],
  depthBefore: 14,
  depthAfter: 13,
  opponent: 'rival',
  timeClass: 'blitz',
  playedAt: game.endTime,
  result: 'loss',
  attempts: 0,
  solved: 0,
}

const endgame: Endgame = {
  id: `${game.url}#endgame`,
  username: 'me',
  gameUrl: game.url,
  color: 'white',
  fen: '8/8/4k3/4p3/4P3/4K3/8/6R1 w - - 0 1',
  ply: 0,
  cp: 300,
  material: 'KRP vs KP',
  opponent: 'rival',
  timeClass: 'blitz',
  playedAt: game.endTime,
  attempts: 0,
  converted: 0,
}

const openingError: OpeningError = {
  id: `${game.url}#opening`,
  username: 'me',
  gameUrl: game.url,
  color: 'white',
  fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
  ply: 2,
  moveNumber: 2,
  cp: 200,
  cpAfter: 0,
  played: { uci: 'g1f3', san: 'Nf3' },
  best: { uci: 'f1c4', san: 'Bc4' },
  line: '1. e4 e5',
  pv: ['f1c4', 'g8f6'],
  depthBefore: 14,
  depthAfter: 13,
  opponent: 'rival',
  timeClass: 'blitz',
  playedAt: game.endTime,
  result: 'loss',
  attempts: 0,
  solved: 0,
}

describe('cache import/export', () => {
  beforeEach(async () => {
    await clearAllData()
  })

  it('round-trips a cache file to another device', async () => {
    await putItem('games', game.url, game)
    await putItem('blunders', blunder.id, blunder)
    await putItem('endgames', endgame.id, endgame)
    await putItem('openingErrors', openingError.id, openingError)

    const file = await exportCache('me', DEFAULT_SETTINGS)
    await clearAllData()
    expect(await getAll('blunders')).toHaveLength(0)

    const summary = await importCache(JSON.parse(JSON.stringify(file)))
    expect(summary).toEqual({ games: 1, blunders: 1, endgames: 1, openingErrors: 1 })
    expect(await getAll<Blunder>('blunders')).toEqual([blunder])
    expect(await getAll<Endgame>('endgames')).toEqual([endgame])
    expect(await getAll<OpeningError>('openingErrors')).toEqual([openingError])
    expect(await getAll<GameRecord>('games')).toEqual([game])
  })

  it('keeps the furthest drill progress when merging', async () => {
    await putItem('blunders', blunder.id, { ...blunder, attempts: 5, solved: 3 })
    await putItem('endgames', endgame.id, { ...endgame, attempts: 2, converted: 1 })
    await putItem('openingErrors', openingError.id, { ...openingError, attempts: 4, solved: 2 })

    const file = await exportCache('me', DEFAULT_SETTINGS)
    const older = {
      ...file,
      blunders: [{ ...blunder, attempts: 1, solved: 1 }],
      endgames: [{ ...endgame, attempts: 1, converted: 0 }],
      openingErrors: [{ ...openingError, attempts: 1, solved: 0 }],
    }
    await importCache(older)

    const [merged] = await getAll<Blunder>('blunders')
    const [mergedEndgame] = await getAll<Endgame>('endgames')
    const [mergedOpening] = await getAll<OpeningError>('openingErrors')
    expect(merged.attempts).toBe(5)
    expect(merged.solved).toBe(3)
    expect(mergedEndgame.attempts).toBe(2)
    expect(mergedEndgame.converted).toBe(1)
    expect(mergedOpening.attempts).toBe(4)
    expect(mergedOpening.solved).toBe(2)
  })

  it('imports older cache files that have no opening errors', async () => {
    await putItem('games', game.url, game)
    const file = await exportCache('me', DEFAULT_SETTINGS)
    const older = { ...file, openingErrors: undefined }
    const summary = await importCache(JSON.parse(JSON.stringify(older)))
    expect(summary.openingErrors).toBe(0)
    expect(await getAll<GameRecord>('games')).toHaveLength(1)
  })

  it('rejects files that did not come from this app', async () => {
    await expect(importCache({ hello: 'world' })).rejects.toThrow(/not exported by this app/)
    await expect(importCache(null)).rejects.toThrow(/not exported by this app/)
  })
})
