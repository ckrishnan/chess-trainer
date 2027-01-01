import { describe, expect, it } from 'vitest'
import { isPawnPlusOneEndgame, materialSignature } from '../analysis/material'

const fen = (board: string) => `${board} w - - 0 1`

describe('isPawnPlusOneEndgame', () => {
  it('accepts pawns with one piece per side', () => {
    expect(isPawnPlusOneEndgame(fen('8/8/4k3/4p3/4P3/4K3/8/6R1'))).toBe(true)
    expect(isPawnPlusOneEndgame(fen('8/8/4k3/4p3/4P3/4K3/8/6N1'))).toBe(true)
    expect(isPawnPlusOneEndgame(fen('8/8/4k3/4p3/4P3/4K3/8/8'))).toBe(true)
  })

  it('rejects queens', () => {
    expect(isPawnPlusOneEndgame(fen('8/8/4k3/4p3/4P3/4K3/8/6Q1'))).toBe(false)
  })

  it('rejects two pieces on one side', () => {
    expect(isPawnPlusOneEndgame(fen('8/8/4k3/4p3/4P3/4K3/6R1/6R1'))).toBe(false)
    expect(isPawnPlusOneEndgame(fen('8/8/4k3/4p3/4P3/4K3/6B1/6N1'))).toBe(false)
  })

  it('rejects positions without pawns', () => {
    expect(isPawnPlusOneEndgame(fen('8/8/4k3/8/8/4K3/8/6R1'))).toBe(false)
  })

  it('rejects the opening', () => {
    expect(isPawnPlusOneEndgame('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(false)
  })

  it('builds readable material signatures', () => {
    expect(materialSignature(fen('8/8/4k3/4p3/4P3/4K3/8/6R1'))).toBe('KRP vs KP')
    expect(materialSignature(fen('8/8/4k3/8/8/4K3/8/6B1'))).toBe('KB vs K')
  })
})
