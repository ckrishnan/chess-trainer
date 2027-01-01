import { strengthFor } from './strength'
import { parseBestMove, parseInfoLine, type InfoLine } from './uci'

export interface Analysis {
  cp: number | null
  mate: number | null
  bestMove: string | null
  pv: string | null
  depth: number | null
  nodes: number | null
  partial: boolean
}

interface Options {
  limitStrength: boolean
  uciElo: number
  skill: number
}

interface Pending {
  onLine: (line: string) => void
  reject: (error: Error) => void
}

export const ENGINE_ID = 'stockfish-19-lite-single'

export function engineUrl(): string {
  return `${import.meta.env.BASE_URL}engine/${ENGINE_ID}.js`
}

export class StockfishEngine {
  private readonly worker: Worker
  private pending: Pending | null = null
  private chain: Promise<void> = Promise.resolve()
  private options: Partial<Options> = {}
  private initPromise: Promise<void> | null = null
  private stopped = false

  constructor(url: string = engineUrl()) {
    this.worker = new Worker(url)
    this.worker.onmessage = (event: MessageEvent) => {
      const line = typeof event.data === 'string' ? event.data : String(event.data)
      this.pending?.onLine(line)
    }
    this.worker.onerror = () => {
      this.pending?.reject(new Error('Engine worker crashed'))
      this.pending = null
    }
  }

  ready(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.enqueue(async () => {
        await this.command('uci', /^uciok/)
        await this.command('isready', /^readyok/)
      })
    }
    return this.initPromise
  }

  async analyze(fen: string, nodes: number): Promise<Analysis> {
    await this.ready()
    return this.enqueue(
      () =>
        new Promise<Analysis>((resolve, reject) => {
          this.applyOptions({ limitStrength: false, skill: 20, uciElo: 1320 })
          let exact: InfoLine | null = null
          let bound: InfoLine | null = null
          this.stopped = false
          this.pending = {
            reject,
            onLine: (line) => {
              if (line.startsWith('bestmove')) {
                const info = exact ?? bound
                resolve({
                  cp: info?.cp ?? null,
                  mate: info?.mate ?? null,
                  bestMove: parseBestMove(line),
                  pv: info?.pv ?? null,
                  depth: info?.depth ?? null,
                  nodes: info?.nodes ?? null,
                  partial: this.stopped,
                })
                return
              }
              const parsed = parseInfoLine(line)
              if (!parsed) return
              if (parsed.bound === null) exact = parsed
              else bound = parsed
            },
          }
          this.send(`position fen ${fen}`)
          this.send(`go nodes ${Math.max(1, Math.round(nodes))}`)
        }),
    )
  }

  /** Plays one move at the given Elo. Returns a UCI move, or null if there is none. */
  async play(fen: string, elo: number): Promise<string | null> {
    await this.ready()
    const config = strengthFor(elo)
    return this.enqueue(
      () =>
        new Promise<string | null>((resolve, reject) => {
          this.applyOptions({
            limitStrength: config.limitStrength,
            uciElo: config.uciElo,
            skill: config.skill,
          })
          this.stopped = false
          this.pending = {
            reject,
            onLine: (line) => {
              if (line.startsWith('bestmove')) resolve(parseBestMove(line))
            },
          }
          this.send(`position fen ${fen}`)
          this.send(`go nodes ${config.nodes}`)
        }),
    )
  }

  /** Interrupts the search in flight; the pending promise resolves with a partial result. */
  stop(): void {
    this.stopped = true
    this.send('stop')
  }

  dispose(): void {
    this.worker.terminate()
  }

  private send(command: string): void {
    this.worker.postMessage(command)
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(task, task)
    this.chain = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private command(command: string, done: RegExp): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      this.pending = {
        reject,
        onLine: (line) => {
          if (done.test(line)) {
            this.pending = null
            resolve(line)
          }
        },
      }
      this.send(command)
    })
  }

  private applyOptions(next: Options): void {
    if (this.options.limitStrength !== next.limitStrength) {
      this.send(`setoption name UCI_LimitStrength value ${next.limitStrength}`)
      this.options.limitStrength = next.limitStrength
    }
    if (this.options.uciElo !== next.uciElo) {
      this.send(`setoption name UCI_Elo value ${next.uciElo}`)
      this.options.uciElo = next.uciElo
    }
    if (this.options.skill !== next.skill) {
      this.send(`setoption name Skill Level value ${next.skill}`)
      this.options.skill = next.skill
    }
  }
}
