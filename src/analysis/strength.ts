export const MIN_ELO = 800
export const MAX_ELO = 2000
export const ELO_STEP = 100

export interface StrengthConfig {
  limitStrength: boolean
  uciElo: number
  skill: number
  nodes: number
}

export const ELO_CHOICES: number[] = []
for (let elo = MIN_ELO; elo <= MAX_ELO; elo += ELO_STEP) ELO_CHOICES.push(elo)

// Stockfish's UCI_Elo floor is 1320, so weaker levels fall back to Skill Level
// plus a hard node cap. Calibrated by feel, easy to retune if it feels off.
const WEAK_LEVELS: Record<number, { skill: number; nodes: number }> = {
  800: { skill: 0, nodes: 200 },
  900: { skill: 2, nodes: 400 },
  1000: { skill: 4, nodes: 700 },
  1100: { skill: 6, nodes: 1200 },
  1200: { skill: 8, nodes: 2000 },
  1300: { skill: 10, nodes: 3200 },
}

export function normalizeElo(elo: number): number {
  const stepped = Math.round(elo / ELO_STEP) * ELO_STEP
  return Math.min(MAX_ELO, Math.max(MIN_ELO, stepped))
}

export function strengthFor(elo: number): StrengthConfig {
  const target = normalizeElo(elo)
  if (target >= 1320) {
    return { limitStrength: true, uciElo: target, skill: 20, nodes: 20000 }
  }
  const weak = WEAK_LEVELS[target] ?? WEAK_LEVELS[MIN_ELO]
  return { limitStrength: false, uciElo: 1320, skill: weak.skill, nodes: weak.nodes }
}
