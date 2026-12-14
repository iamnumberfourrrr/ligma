/**
 * Loads the demo data into the SQLite file: `bun scripts/seed.ts | bun docker/seed.ts`.
 * Reads SQL from standard input and runs it in one transaction.
 */
import { text } from 'node:stream/consumers'
import { openDatabase } from '../src/platform/runtime.docker'

const sql = await text(process.stdin)
const db = openDatabase()
db.exec(`begin;\n${sql}\ncommit;`)
db.close()
console.log('[db] demo data loaded')
