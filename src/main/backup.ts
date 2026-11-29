import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { closeDatabase, snapshotTo } from './db'
import { readSettings, resolvePath } from './settings'
import { openDatabase } from './sqlite-driver'

export interface BackupResult {
  path: string
  files: number
  bytes: number
}

export interface RestoreResult {
  path: string
  safetyCopy: string
}

function stamp(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function sizeOf(dir: string): { files: number; bytes: number } {
  let files = 0
  let bytes = 0
  const walk = (current: string): void => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else {
        files += 1
        bytes += fs.statSync(full).size
      }
    }
  }
  walk(dir)
  return { files, bytes }
}

/** 备份到用户选择的父目录，自动建 petition-backup-时间戳 子目录 */
export function createBackup(targetParent: string): BackupResult {
  const target = path.join(targetParent, `petition-backup-${stamp()}`)
  fs.mkdirSync(target, { recursive: true })
  const settings = readSettings()
  const dbFile = resolvePath(settings.dbPath) || path.join(app.getPath('userData'), 'petition.db')
  const attachments = resolvePath(settings.attachmentsDir)
  // VACUUM INTO 生成一致性快照，避免直接复制正在写入的库
  snapshotTo(path.join(target, 'petition.db'))
  if (attachments && fs.existsSync(attachments)) {
    fs.cpSync(attachments, path.join(target, 'Attachments'), { recursive: true })
  }
  fs.writeFileSync(
    path.join(target, 'backup.json'),
    JSON.stringify(
      {
        app: 'petition',
        version: app.getVersion(),
        createdAt: new Date().toISOString(),
        sourceDb: dbFile,
        sourceAttachments: attachments,
      },
      null,
      2,
    ),
  )
  const { files, bytes } = sizeOf(target)
  return { path: target, files, bytes }
}

function validateBackup(dir: string): string {
  const dbFile = path.join(dir, 'petition.db')
  if (!fs.existsSync(dbFile)) throw new Error('所选文件夹不是有效备份：缺少 petition.db')
  const db = openDatabase(dbFile)
  try {
    db.pragma('integrity_check')
    const row = db.prepare('SELECT count(*) AS n FROM Complaint').get()
    if (!row) throw new Error('备份数据库无法读取')
  } finally {
    db.close()
  }
  return dbFile
}

/** 从备份目录恢复：先给当前库留安全副本，再覆盖 DB 与附件 */
export function restoreBackup(dir: string): RestoreResult {
  const backupDb = validateBackup(dir)
  const settings = readSettings()
  const dbFile = resolvePath(settings.dbPath) || path.join(app.getPath('userData'), 'petition.db')
  const attachments = resolvePath(settings.attachmentsDir)
  const safetyCopy = `${dbFile}.pre-restore-${stamp()}`
  closeDatabase()
  if (fs.existsSync(dbFile)) fs.copyFileSync(dbFile, safetyCopy)
  fs.copyFileSync(backupDb, dbFile)
  const backupAttachments = path.join(dir, 'Attachments')
  if (attachments && fs.existsSync(backupAttachments)) {
    fs.rmSync(attachments, { recursive: true, force: true })
    fs.cpSync(backupAttachments, attachments, { recursive: true })
  }
  return { path: dir, safetyCopy }
}
