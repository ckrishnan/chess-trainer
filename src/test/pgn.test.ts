import { describe, expect, it } from 'vitest'
import { buildLine, moveLabels } from '../analysis/pgn'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('buildLine', () => {
  it('turns a UCI principal variation into positions and SAN moves', () => {
    const line = buildLine(START, ['e2e4', 'e7e5', 'g1f3'])
    expect(line).toHaveLength(4)
    expect(line[0]).toEqual({ fen: START, san: null })
    expect(line.slice(1).map((position) => position.san)).toEqual(['e4', 'e5', 'Nf3'])
    expect(line[3].fen.split(' ')[1]).toBe('b')
  })

  it('stops at the first move that does not fit the position', () => {
    expect(buildLine(START, ['e2e4', 'e2e4', 'e7e5'])).toHaveLength(2)
  })
})

describe('moveLabels', () => {
  it('numbers moves from the FEN, for either side to move', () => {
    expect(moveLabels('8/8/8/8/8/8/8/8 w - - 0 35', 3)).toEqual(['35.', '', '36.'])
    expect(moveLabels('8/8/8/8/8/8/8/8 b - - 0 35', 3)).toEqual(['35...', '36.', ''])
  })
})
