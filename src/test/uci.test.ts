import { describe, expect, it } from 'vitest'
import { parseBestMove, parseInfoLine } from '../analysis/uci'

describe('parseInfoLine', () => {
  it('reads a normal score line', () => {
    const info = parseInfoLine(
      'info depth 12 seldepth 17 multipv 1 score cp 122 nodes 20029 nps 134422 hashfull 0 tbhits 0 time 149 pv e2e4 e7e5 g1f3',
    )
    expect(info).toMatchObject({ depth: 12, multipv: 1, cp: 122, mate: null, bound: null, nodes: 20029 })
    expect(info?.pv).toBe('e2e4 e7e5 g1f3')
  })

  it('reads mate scores and bounds', () => {
    const mate = parseInfoLine('info depth 20 score mate -3 nodes 1000 pv h7h8q')
    expect(mate).toMatchObject({ cp: null, mate: -3, bound: null })
    const bound = parseInfoLine('info depth 12 score cp 178 lowerbound nodes 20008 pv d2d4')
    expect(bound).toMatchObject({ cp: 178, bound: 'lower' })
  })

  it('ignores lines without a score and debug strings', () => {
    expect(parseInfoLine('info string NNUE evaluation using nn-xxx.nnue')).toBeNull()
    expect(parseInfoLine('info depth 1 currmove e2e4 currmovenumber 1')).toBeNull()
    expect(parseInfoLine('bestmove e2e4')).toBeNull()
  })
})

describe('parseBestMove', () => {
  it('returns the move and treats (none) as null', () => {
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4')
    expect(parseBestMove('bestmove (none)')).toBeNull()
  })
})
