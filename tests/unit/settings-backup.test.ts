import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { __electronMock } from '../stubs/electron'
import {
  baseDir,
  CLUE_SLA_DEFAULT_DAYS,
  copyDatabase,
  defaults,
  readSettings,
  resolveIoDir,
  resolvePath,
  safeFileName,
  SLA_DEFAULT_DAYS,
  SOON_DEFAULT_DAYS,
  stampedName,
  toRelative,
  writeSettings,
} from '../../src/main/settings'
import { createBackup, restoreBackup } from '../../src/main/backup'
import {
  changePassword,
  closeDatabase,
  getAttachment,
  getComplaint,
  initDb,
  listAttachments,
  saveComplaint,
} from '../../src/main/db'
import { installLogging, logPath } from '../../src/main/logger'

let tempRoot = ''

beforeEach(() => {
  __electronMock.reset()
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'petition-settings-'))
  __electronMock.setPath('userData', path.join(tempRoot, 'data'))
  __electronMock.setPath('downloads', path.join(tempRoot, 'downloads'))
  __electronMock.setPath('appPath', tempRoot)
  __electronMock.setVersion('0.4.2')
  process.env['MALL_SQLITE_DRIVER'] = 'node:sqlite'
})

afterEach(() => {
  closeDatabase()
  __electronMock.reset()
  fs.rmSync(tempRoot, { recursive: true, force: true })
})

describe('settings', () => {
  it('returns defaults and resolves relative paths under userData', () => {
    expect(defaults()).toEqual({
      dbPath: 'petition.db',
      attachmentsDir: 'Attachments',
      importDir: 'Attachments/导入',
      exportDir: 'Attachments/导出',
      letterSlaDays: SLA_DEFAULT_DAYS,
      clueSlaDays: CLUE_SLA_DEFAULT_DAYS,
      soonDays: SOON_DEFAULT_DAYS,
      disposeDays: 180,
      allowUnlinkClue: true,
    })
    expect(readSettings()).toEqual(defaults())
    expect(baseDir()).toBe(path.join(tempRoot, 'data'))
    expect(resolvePath('Attachments')).toBe(path.join(tempRoot, 'data', 'Attachments'))
    expect(toRelative(path.join(tempRoot, 'data', 'Attachments'))).toBe('Attachments')
    const outside = path.join(tempRoot, 'outside')
    expect(toRelative(outside)).toBe(outside)
    expect(resolvePath(outside)).toBe(outside)
  })

  it('normalizes relative paths and clamps day settings', () => {
    const saved = writeSettings({
      dbPath: path.join(tempRoot, 'data', 'custom.db'),
      attachmentsDir: path.join(tempRoot, 'data', 'Files'),
      importDir: path.join(tempRoot, 'outside', 'in'),
      exportDir: '',
      letterSlaDays: 0,
      clueSlaDays: 9999,
      soonDays: 'abc' as unknown as number,
      disposeDays: 30.4,
      allowUnlinkClue: false,
    })
    expect(saved.dbPath).toBe('custom.db')
    expect(saved.attachmentsDir).toBe('Files')
    expect(saved.importDir).toBe(path.join(tempRoot, 'outside', 'in'))
    expect(saved.exportDir).toBe('Attachments/导出')
    expect(saved.letterSlaDays).toBe(1)
    expect(saved.clueSlaDays).toBe(3650)
    expect(saved.soonDays).toBe(15)
    expect(saved.disposeDays).toBe(30)
    expect(saved.allowUnlinkClue).toBe(false)
    expect(readSettings()).toEqual(saved)

    fs.writeFileSync(path.join(baseDir(), 'settings.json'), '{broken')
    expect(readSettings()).toEqual(defaults())
  })

  it('creates IO directories, stamps filenames and sanitizes names', () => {
    const importDir = resolveIoDir('import')
    expect(fs.existsSync(importDir)).toBe(true)
    expect(stampedName('导出', 'xlsx', new Date(2026, 0, 2, 3, 4, 5))).toBe('导出-20260102-030405.xlsx')
    expect(safeFileName('a/b:c*?"<>|d')).toBe('a_b_c______d')
  })

  it('copies a database only when the target does not exist', () => {
    const src = path.join(baseDir(), 'source.db')
    const dest = path.join(baseDir(), 'copied', 'dest.db')
    fs.mkdirSync(baseDir(), { recursive: true })
    fs.writeFileSync(src, 'source')
    expect(copyDatabase('source.db', 'copied/dest.db')).toBe(true)
    expect(fs.readFileSync(dest, 'utf8')).toBe('source')
    fs.writeFileSync(src, 'changed')
    expect(copyDatabase('source.db', 'copied/dest.db')).toBe(false)
    expect(fs.readFileSync(dest, 'utf8')).toBe('source')
    expect(copyDatabase('missing.db', 'copy2.db')).toBe(false)
  })
})

describe('backup and restore', () => {
  it('creates a consistent backup and restores database, attachments and safety copy', () => {
    initDb()
    changePassword(1, 'TestPass123!')
    fs.writeFileSync(path.join(baseDir(), 'sample.txt'), 'attachment-data')
    const code = saveComplaint(
      {
        OriginalCode: 'XF-BACKUP-001',
        Category: '信访件',
        ReceiveTime: '2026-01-02 10:00:00',
        TargetType: '个人',
        TargetName: '张三',
        ProblemSummary: '备份测试',
        IsCompleted: '否',
      },
      true,
    )
    const attachmentsDir = path.join(baseDir(), 'Attachments')
    fs.mkdirSync(attachmentsDir, { recursive: true })
    fs.writeFileSync(path.join(attachmentsDir, 'sample.txt'), 'attachment-data')

    const backupRoot = path.join(tempRoot, 'backups')
    fs.mkdirSync(backupRoot, { recursive: true })
    const created = createBackup(backupRoot)
    expect(created.files).toBeGreaterThanOrEqual(3)
    expect(created.bytes).toBeGreaterThan(0)
    expect(fs.existsSync(path.join(created.path, 'petition.db'))).toBe(true)
    expect(fs.existsSync(path.join(created.path, 'Attachments', 'sample.txt'))).toBe(true)
    const manifest = JSON.parse(fs.readFileSync(path.join(created.path, 'backup.json'), 'utf8'))
    expect(manifest.app).toBe('petition')
    expect(manifest.version).toBe('0.4.2')

    fs.writeFileSync(path.join(attachmentsDir, 'sample.txt'), 'modified')
    const restored = restoreBackup(created.path)
    expect(restored.path).toBe(created.path)
    expect(fs.existsSync(restored.safetyCopy)).toBe(true)
    expect(fs.readFileSync(path.join(attachmentsDir, 'sample.txt'), 'utf8')).toBe('attachment-data')
    initDb()
    expect(getComplaint(code)?.OriginalCode).toBe(code)
    expect(listAttachments(code)).toHaveLength(0)

    const invalid = path.join(tempRoot, 'invalid-backup')
    fs.mkdirSync(invalid, { recursive: true })
    expect(() => restoreBackup(invalid)).toThrow('缺少 petition.db')
  })
})

describe('logger', () => {
  it('writes logs into the data directory', () => {
    const file = installLogging(baseDir())
    expect(file).toContain(path.join('logs', 'app-'))
    expect(logPath()).toBe(file)
    expect(fs.existsSync(file)).toBe(true)
    const original = console.log
    try {
      console.log('unit-log-message')
    } finally {
      console.log = original
    }
    expect(fs.readFileSync(file, 'utf8')).toContain('unit-log-message')
  })

  it('falls back to console-only logging when the directory cannot be created', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'petition-log-fail-'))
    const blocker = path.join(root, 'blocker')
    fs.writeFileSync(blocker, 'x')
    const warn = console.warn
    console.warn = () => undefined
    try {
      expect(installLogging(path.join(blocker, 'logs'))).toBe('')
      expect(logPath()).toBe('')
    } finally {
      console.warn = warn
      installLogging(baseDir())
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})

