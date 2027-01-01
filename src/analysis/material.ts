export interface PieceCounts {
  queens: number
  rooks: number
  bishops: number
  knights: number
  pawns: number
}

export function countMaterial(fen: string): { white: PieceCounts; black: PieceCounts } {
  const board = fen.split(' ')[0]
  const white: PieceCounts = { queens: 0, rooks: 0, bishops: 0, knights: 0, pawns: 0 }
  const black: PieceCounts = { queens: 0, rooks: 0, bishops: 0, knights: 0, pawns: 0 }
  for (const char of board) {
    const target = char === char.toUpperCase() ? white : black
    switch (char.toLowerCase()) {
      case 'q':
        target.queens++
        break
      case 'r':
        target.rooks++
        break
      case 'b':
        target.bishops++
        break
      case 'n':
        target.knights++
        break
      case 'p':
        target.pawns++
        break
    }
  }
  return { white, black }
}

/**
 * "Pawn + 1 piece" endgame rule: no queens anywhere, at least one pawn on the
 * board, and neither side has more than one piece besides its pawns and king.
 * Rooks and minor pieces both count as that one piece.
 */
export function isPawnPlusOneEndgame(fen: string): boolean {
  const { white, black } = countMaterial(fen)
  if (white.queens + black.queens > 0) return false
  if (white.pawns + black.pawns < 1) return false
  return piecesOf(white) <= 1 && piecesOf(black) <= 1
}

function piecesOf(counts: PieceCounts): number {
  return counts.rooks + counts.bishops + counts.knights
}

export function materialSignature(fen: string): string {
  const { white, black } = countMaterial(fen)
  return `${side(white)} vs ${side(black)}`
}

function side(counts: PieceCounts): string {
  const parts = ['K']
  if (counts.queens) parts.push(`Q${counts.queens > 1 ? counts.queens : ''}`)
  if (counts.rooks) parts.push(`R${counts.rooks > 1 ? counts.rooks : ''}`)
  if (counts.bishops) parts.push(`B${counts.bishops > 1 ? counts.bishops : ''}`)
  if (counts.knights) parts.push(`N${counts.knights > 1 ? counts.knights : ''}`)
  if (counts.pawns) parts.push(`P${counts.pawns > 1 ? counts.pawns : ''}`)
  return parts.join('')
}
