import { Chess, type Square } from 'chess.js'
import { useMemo, useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'

export interface BoardArrow {
  from: string
  to: string
  color?: string
}

interface BoardProps {
  fen: string
  orientation?: 'white' | 'black'
  interactive?: boolean
  arrows?: BoardArrow[]
  highlight?: string[]
  onMove?: (uci: string) => void
}

/**
 * Board wrapper adding tap-to-move on top of react-chessboard's drag and drop,
 * which matters a lot on a phone.
 */
export function Board({ fen, orientation = 'white', interactive = true, arrows = [], highlight = [], onMove }: BoardProps) {
  const [selected, setSelected] = useState<string | null>(null)

  const position = useMemo(() => new Chess(fen), [fen])

  const targets = useMemo(() => {
    if (!selected) return []
    try {
      return position.moves({ square: selected as Square, verbose: true }).map((move) => move.to)
    } catch {
      return []
    }
  }, [position, selected])

  const tryMove = (from: string, to: string): boolean => {
    if (!onMove || !interactive) return false
    const probe = new Chess(fen)
    try {
      const move = probe.move({ from, to, promotion: 'q' })
      if (!move) return false
      setSelected(null)
      onMove(`${move.from}${move.to}${move.promotion ?? ''}`)
      return true
    } catch {
      return false
    }
  }

  const squareStyles: Record<string, CSSProperties> = {}
  for (const square of highlight) squareStyles[square] = { background: 'rgba(250, 204, 21, 0.45)' }
  for (const square of targets) {
    squareStyles[square] = { ...squareStyles[square], background: 'rgba(74, 222, 128, 0.35)' }
  }
  if (selected) squareStyles[selected] = { background: 'rgba(56, 189, 248, 0.5)' }

  const handleSquareClick = ({ square }: { square: string }) => {
    if (!interactive || !onMove) return
    if (selected && selected !== square) {
      if (tryMove(selected, square)) return
    }
    const piece = position.get(square as Square)
    setSelected(piece ? square : null)
  }

  return (
    <div className="board-wrap">
      <Chessboard
        options={{
          id: 'trainer-board',
          position: fen,
          boardOrientation: orientation,
          allowDragging: interactive,
          allowDrawingArrows: false,
          animationDurationInMs: 120,
          showAnimations: true,
          squareStyles,
          arrows: arrows.map((arrow) => ({
            startSquare: arrow.from,
            endSquare: arrow.to,
            color: arrow.color ?? 'rgba(56, 189, 248, 0.85)',
          })),
          boardStyle: { borderRadius: '10px', overflow: 'hidden', width: '100%' },
          darkSquareStyle: { backgroundColor: '#6b7f9e' },
          lightSquareStyle: { backgroundColor: '#dfe6f0' },
          onPieceDrop: ({ sourceSquare, targetSquare }) => (targetSquare ? tryMove(sourceSquare, targetSquare) : false),
          onSquareClick: handleSquareClick,
        }}
      />
    </div>
  )
}
