export interface InfoLine {
  depth: number | null
  multipv: number
  cp: number | null
  mate: number | null
  bound: 'upper' | 'lower' | null
  nodes: number | null
  pv: string | null
}

const DEPTH = /(?:^| )depth (\d+)/
const MULTIPV = / multipv (\d+)/
const SCORE = / score (cp|mate) (-?\d+)(?:\s+(upper|lower)bound)?/
const NODES = / nodes (\d+)/
const PV = / pv (.+)$/

/** Parses a UCI `info` line that carries a score. Returns null for everything else. */
export function parseInfoLine(line: string): InfoLine | null {
  if (!line.startsWith('info ')) return null
  if (line.startsWith('info string')) return null
  const score = SCORE.exec(line)
  if (!score) return null
  const kind = score[1]
  const value = Number(score[2])
  const depth = DEPTH.exec(line)
  const multipv = MULTIPV.exec(line)
  const nodes = NODES.exec(line)
  const pv = PV.exec(line)
  return {
    depth: depth ? Number(depth[1]) : null,
    multipv: multipv ? Number(multipv[1]) : 1,
    cp: kind === 'cp' ? value : null,
    mate: kind === 'mate' ? value : null,
    bound: (score[3] as 'upper' | 'lower' | undefined) ?? null,
    nodes: nodes ? Number(nodes[1]) : null,
    pv: pv ? pv[1].trim() : null,
  }
}

export function parseBestMove(line: string): string | null {
  const match = /^bestmove (\S+)/.exec(line)
  if (!match) return null
  return match[1] === '(none)' ? null : match[1]
}
