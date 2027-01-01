import { Chess, type Square } from 'chess.js'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { Chessboard, type SquareRenderer } from 'react-chessboard'
import { EvalBar } from './EvalBar'

export interface BoardArrow {
  from: string
  to: string
  color?: string
}

interface BoardProps {
  fen: string
  orientation?: 'white' | 'black'
  interactive?: boolean
  /** Arrows owned by the app, e.g. the engine's best move. */
  arrows?: BoardArrow[]
  highlight?: string[]
  allowArrows?: boolean
  /** Engine evaluation from White's point of view; pass null while it is unknown. */
  evalCp?: number | null
  onMove?: (uci: string) => void
}

const ENGINE_ARROW_COLOR = 'rgba(56, 189, 248, 0.85)'
const USER_ARROW_COLOR = 'rgba(250, 204, 21, 0.9)'
const PREVIEW_ARROW_COLOR = 'rgba(250, 204, 21, 0.5)'

/** True on phones and tablets, where there is no right mouse button. */
function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
}

/**
 * Board wrapper on top of react-chessboard that adds tap-to-move, right-button
 * drag arrows (with a live preview, like lichess) and, on touch screens, a
 * "Draw arrows" mode that draws an arrow from two taps.
 */
export function Board({
  fen,
  orientation = 'white',
  interactive = true,
  arrows = [],
  highlight = [],
  allowArrows = true,
  evalCp,
  onMove,
}: BoardProps) {
  const [selected, setSelected] = useState<string | null>(null)
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([])
  const [arrowMode, setArrowMode] = useState(false)
  const [tapStart, setTapStart] = useState<string | null>(null)
  const [dragFrom, setDragFrom] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [shownFen, setShownFen] = useState(fen)
  const [touch] = useState(isTouchDevice)
  const dragFromRef = useRef<string | null>(null)

  // A new position means a fresh start; keep the drawing mode, drop what was drawn.
  if (shownFen !== fen) {
    setShownFen(fen)
    setSelected(null)
    setTapStart(null)
    setDragFrom(null)
    setHover(null)
    setUserArrows([])
  }

  const position = useMemo(() => new Chess(fen), [fen])
  const canMove = interactive && !arrowMode

  useEffect(() => {
    // Finishes a right-button drag that ends outside the board.
    const onWindowMouseUp = () => {
      if (!dragFromRef.current) return
      dragFromRef.current = null
      setDragFrom(null)
      setHover(null)
    }
    window.addEventListener('mouseup', onWindowMouseUp)
    return () => window.removeEventListener('mouseup', onWindowMouseUp)
  }, [])

  const targets = useMemo(() => {
    if (!selected || !canMove) return []
    try {
      return position.moves({ square: selected as Square, verbose: true }).map((move) => move.to as string)
    } catch {
      return []
    }
  }, [position, selected, canMove])

  const toggleArrow = (from: string, to: string) => {
    if (from === to) {
      // Right-click on a square without dragging clears the board, as on lichess.
      setUserArrows([])
      return
    }
    setUserArrows((list) =>
      list.some((arrow) => arrow.from === from && arrow.to === to)
        ? list.filter((arrow) => !(arrow.from === from && arrow.to === to))
        : [...list, { from, to }],
    )
  }

  const tryMove = (from: string, to: string): boolean => {
    if (!onMove || !canMove) return false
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
  if (selected) squareStyles[selected] = { background: 'rgba(56, 189, 248, 0.5)' }
  const arrowAnchor = dragFrom ?? tapStart
  if (arrowAnchor) squareStyles[arrowAnchor] = { background: 'rgba(250, 204, 21, 0.6)' }

  // Legal moves show as dots on empty squares and rings around pieces that can be taken.
  const renderSquare: SquareRenderer = ({ square, piece, children }) => {
    const isTarget = targets.includes(square)
    return (
      <div className="square-content" style={{ ...squareStyles[square] }}>
        {children}
        {isTarget && (piece ? <span className="move-ring" /> : <span className="move-dot" />)}
      </div>
    )
  }

  const handleSquareClick = ({ square }: { square: string }) => {
    if (arrowMode) {
      if (!tapStart) {
        setTapStart(square)
        return
      }
      toggleArrow(tapStart, square)
      setTapStart(null)
      return
    }
    if (!canMove || !onMove) return
    if (selected && selected !== square) {
      if (tryMove(selected, square)) return
    }
    const piece = position.get(square as Square)
    setSelected(piece ? square : null)
  }

  const handleMouseDown = ({ square }: { square: string }, event: MouseEvent) => {
    if (!allowArrows || event.button !== 2) return
    event.preventDefault()
    dragFromRef.current = square
    setDragFrom(square)
    setHover(null)
  }

  const handleMouseOver = ({ square }: { square: string }) => {
    if (dragFromRef.current) setHover(square)
  }

  const handleMouseUp = ({ square }: { square: string }, event: MouseEvent) => {
    const from = dragFromRef.current
    if (!allowArrows || event.button !== 2 || !from) return
    dragFromRef.current = null
    setDragFrom(null)
    setHover(null)
    toggleArrow(from, square)
  }

  const boardArrows = [
    ...arrows.map((arrow) => ({
      startSquare: arrow.from,
      endSquare: arrow.to,
      color: arrow.color ?? ENGINE_ARROW_COLOR,
    })),
    ...userArrows.map((arrow) => ({ startSquare: arrow.from, endSquare: arrow.to, color: USER_ARROW_COLOR })),
    ...(allowArrows && dragFrom && hover && hover !== dragFrom
      ? [{ startSquare: dragFrom, endSquare: hover, color: PREVIEW_ARROW_COLOR }]
      : []),
  ]

  return (
    <div className="board-wrap">
      <div className="board-row">
        {evalCp !== undefined && <EvalBar cp={evalCp} orientation={orientation} />}
        <div className="board-area">
          <Chessboard
        options={{
          id: 'trainer-board',
          position: fen,
          boardOrientation: orientation,
          allowDragging: canMove,
          allowDrawingArrows: false,
          animationDurationInMs: 120,
          showAnimations: true,
          squareStyles,
          arrows: boardArrows,
          boardStyle: { borderRadius: '10px', overflow: 'hidden', width: '100%' },
          darkSquareStyle: { backgroundColor: '#6b7f9e' },
          lightSquareStyle: { backgroundColor: '#dfe6f0' },
          onPieceDrop: ({ sourceSquare, targetSquare }) => (targetSquare ? tryMove(sourceSquare, targetSquare) : false),
          onSquareClick: handleSquareClick,
          onMouseOverSquare: handleMouseOver,
          onSquareMouseDown: handleMouseDown,
          onSquareMouseUp: handleMouseUp,
          squareRenderer: renderSquare,
        }}
          />
        </div>
      </div>

      {allowArrows && touch && (
        <div className="board-tools">
          <button
            type="button"
            className={`chip ${arrowMode ? 'active' : ''}`}
            aria-pressed={arrowMode}
            onClick={() => {
              setArrowMode((on) => !on)
              setTapStart(null)
              setSelected(null)
            }}
          >
            {arrowMode ? 'Drawing arrows — tap to stop' : 'Draw arrows'}
          </button>
          {userArrows.length > 0 && (
            <button type="button" className="chip" onClick={() => setUserArrows([])}>
              Clear arrows
            </button>
          )}
        </div>
      )}
      {arrowMode && (
        <p className="hint board-hint">
          Tap the start square, then the end square. Tap a drawn arrow again to remove it.
        </p>
      )}
    </div>
  )
}
