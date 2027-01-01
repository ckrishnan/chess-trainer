import type { CSSProperties } from 'react'
import { formatCp } from '../analysis/types'

interface EvalBarProps {
  /** Centipawns from White's point of view; null when unknown. */
  cp: number | null
  orientation?: 'white' | 'black'
}

/** Logistic curve: 0 → 50 %, +1.5 → ~62 %, +5 → ~84 %, mate → ~100 %. */
function whitePercent(cp: number): number {
  const share = 100 / (1 + Math.exp(-cp / 300))
  return Math.min(100, Math.max(0, share))
}

export function EvalBar({ cp, orientation = 'white' }: EvalBarProps) {
  const known = cp !== null && Number.isFinite(cp)
  const percent = known ? whitePercent(cp) : 50
  const label = known ? formatCp(cp) : '–'
  const fillStyle: CSSProperties =
    orientation === 'white' ? { height: `${percent}%`, bottom: 0 } : { height: `${percent}%`, top: 0 }

  return (
    <div
      className="eval-bar"
      role="img"
      aria-label={`Engine evaluation ${label}`}
      title={`Engine evaluation ${label}`}
    >
      <div className="eval-bar-fill" style={fillStyle} />
      <span className="eval-bar-label">{label}</span>
    </div>
  )
}
