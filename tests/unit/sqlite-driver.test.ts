import { afterEach, describe, expect, it } from 'vitest'
import { openDatabase, type DriverName, type SqliteHandle } from '../../src/main/sqlite-driver'

const originalDriver = process.env['MALL_SQLITE_DRIVER']

afterEach(() => {
  if (originalDriver === undefined) delete process.env['MALL_SQLITE_DRIVER']
  else process.env['MALL_SQLITE_DRIVER'] = originalDriver
})

function exerciseDriver(driver: DriverName): void {
  const db = openDatabase(':memory:', driver)
  try {
    expect(db.driver).toBe(driver)
    db.exec('CREATE TABLE sample (id INTEGER PRIMARY KEY, name TEXT NOT NULL)')
    db.pragma('foreign_keys = ON')
    const insert = db.prepare('INSERT INTO sample (name) VALUES (?)')
    const first = insert.run('alpha')
    expect(first.changes).toBe(1)
    expect(first.lastInsertRowid).toBeGreaterThan(0)
    insert.run('beta')

    expect(db.prepare('SELECT name FROM sample WHERE id = ?').get(first.lastInsertRowid)).toEqual({
      name: 'alpha',
    })
    expect(db.prepare('SELECT name FROM sample ORDER BY id').all()).toEqual([
      { name: 'alpha' },
      { name: 'beta' },
    ])

    const committed = db.transaction(() => {
      db.prepare('UPDATE sample SET name = ? WHERE name = ?').run('gamma', 'beta')
      return 'done'
    })
    expect(committed).toBe('done')
    expect(db.prepare("SELECT name FROM sample WHERE name = 'gamma'").get()).toEqual({ name: 'gamma' })

    expect(() =>
      db.transaction(() => {
        db.prepare('INSERT INTO sample (name) VALUES (?)').run('rolled-back')
        throw new Error('abort')
      }),
    ).toThrow('abort')
    expect(db.prepare("SELECT name FROM sample WHERE name = 'rolled-back'").get()).toBeUndefined()
  } finally {
    db.close()
  }
}

function nodeTransactionFailureClosesHandle(): void {
  const db: SqliteHandle = openDatabase(':memory:', 'node:sqlite')
  expect(() =>
    db.transaction(() => {
      db.close()
      throw new Error('closed-mid-transaction')
    }),
  ).toThrow('closed-mid-transaction')
}

describe('sqlite driver', () => {
  it('supports the node:sqlite driver', () => {
    exerciseDriver('node:sqlite')
  })

  it('supports the better-sqlite3 driver', () => {
    exerciseDriver('better-sqlite3')
  })

  it('honours MALL_SQLITE_DRIVER over the preferred driver', () => {
    process.env['MALL_SQLITE_DRIVER'] = 'better-sqlite3'
    const db = openDatabase(':memory:', 'node:sqlite')
    try {
      expect(db.driver).toBe('better-sqlite3')
    } finally {
      db.close()
    }
  })

  it('rethrows the original error when rollback also fails', () => {
    nodeTransactionFailureClosesHandle()
  })
})
