import type { DatabaseSync, SQLInputValue } from 'node:sqlite'

/**
 * Makes a SQLite file look like a D1 database, so Drizzle and Better Auth run the
 * same code in Docker as on Cloudflare. Covers what `drizzle-orm/d1` calls:
 * prepare, bind, all, run, raw, first, batch and exec.
 */
export function d1FromSqlite(db: DatabaseSync): D1Database {
  const meta = (started: number, changes = 0, lastRowId = 0) => ({
    duration: performance.now() - started,
    changes,
    last_row_id: lastRowId,
    changed_db: changes > 0,
    size_after: 0,
    rows_read: 0,
    rows_written: changes,
  })

  const toParam = (value: unknown): SQLInputValue => {
    if (value === undefined) throw new TypeError('D1_TYPE_ERROR: undefined is not a SQL value')
    if (typeof value === 'boolean') return value ? 1 : 0
    if (value instanceof ArrayBuffer) return new Uint8Array(value)
    return value as SQLInputValue
  }

  class Statement {
    constructor(
      private readonly sql: string,
      private readonly params: SQLInputValue[] = [],
    ) {}

    bind(...values: unknown[]) {
      return new Statement(this.sql, values.map(toParam))
    }

    /** Runs the statement now. Rows come back as arrays when `arrays` is set. */
    execute(arrays = false) {
      const started = performance.now()
      const statement = db.prepare(this.sql)
      const columns = statement.columns().map((column) => column.name)
      if (columns.length === 0) {
        const { changes, lastInsertRowid } = statement.run(...this.params)
        return {
          columns,
          rows: [],
          meta: meta(started, Number(changes), Number(lastInsertRowid)),
        }
      }
      statement.setReturnArrays(arrays)
      const rows: unknown[] = statement.all(...this.params)
      // A write with RETURNING has columns too, so ask SQLite what it changed.
      const writes = /^\s*(insert|update|delete|replace)\b/i.test(this.sql)
      const changed = writes
        ? (db.prepare('select changes() as c, last_insert_rowid() as r').get() as {
            c: number
            r: number
          })
        : { c: 0, r: 0 }
      return { columns, rows, meta: meta(started, changed.c, changed.r) }
    }

    result() {
      const { rows, meta } = this.execute()
      // node:sqlite rows have no prototype; plain objects are safer to pass around.
      return { success: true as const, results: rows.map((row) => ({ ...(row as object) })), meta }
    }

    async all() {
      return this.result()
    }

    async run() {
      return this.result()
    }

    async first(column?: string) {
      const row = this.result().results[0] as Record<string, unknown> | undefined
      if (!row) return null
      return column === undefined ? row : (row[column] ?? null)
    }

    async raw(options?: { columnNames?: boolean }) {
      const { columns, rows } = this.execute(true)
      return options?.columnNames ? [columns, ...rows] : rows
    }
  }

  const shim = {
    prepare: (sql: string) => new Statement(sql),
    async batch(statements: Statement[]) {
      db.exec('begin immediate')
      try {
        const results = statements.map((statement) => statement.result())
        db.exec('commit')
        return results
      } catch (error) {
        db.exec('rollback')
        throw error
      }
    },
    async exec(sql: string) {
      const started = performance.now()
      db.exec(sql)
      return { count: 1, duration: performance.now() - started }
    },
    withSession: () => shim,
    dump: async () => {
      throw new Error('dump() is not available outside Cloudflare D1')
    },
  }
  return shim as unknown as D1Database
}
