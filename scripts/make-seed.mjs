// Turns an exported cache file into the slim seed cache that ships with the app.
// Usage: npm run seed -- path/to/exported-cache.json
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const [, , input = 'family-cache.json', output = 'public/seed/family-cache.json'] = process.argv
const data = JSON.parse(readFileSync(input, 'utf8'))

if (data?.app !== 'chess-blunder-tracker') throw new Error(`${input} is not a cache exported by this app`)

// PGNs are the bulk of the file and are only needed for re-analysis on a device.
for (const game of data.games ?? []) game.pgn = ''
data.note = 'Pre-analysed family cache. PGNs are stripped; scan on a device to refill them.'

mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, JSON.stringify(data))
console.log(
  `wrote ${output}: ${data.games.length} games, ${data.blunders.length} blunders, ${(data.openingErrors ?? []).length} opening errors, ${data.endgames.length} endgames`,
)
