#!/usr/bin/env node
/**
 * 验证绿色压缩包解压后的真实行为：
 * - 不设置 MALL_USER_DATA 时，数据目录必须是解压目录内的 data/；
 * - 首次启动复制基础库后，业务表为空、管理员和字典数量正确；
 * - 设置文件只保存相对路径。
 */
import { _electron as electron } from '@playwright/test'
import Database from 'better-sqlite3'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'

const root = process.cwd()
const outputDir = path.join(root, 'test-results', 'portable')
const runDir = path.join(outputDir, 'run')
const checks = []
const failures = []

function arg(name) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail: String(detail) })
  if (!ok) failures.push(detail ? `${name}：${detail}` : name)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

function timeout(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    timer.unref?.()
  })
}

function quotePowerShell(value) {
  return `'${String(value).replace(/'/g, "''")}'`
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command} 退出码 ${result.status}`)
}

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(full, out)
    else out.push(full)
  }
  return out
}

function defaultZip() {
  const releaseDir = path.join(root, 'release')
  if (!fs.existsSync(releaseDir)) return ''
  const suffix =
    process.platform === 'win32'
      ? /-win-x64-portable\.zip$/i
      : process.platform === 'darwin'
        ? /-mac-arm64-portable\.zip$/i
        : /-portable\.zip$/i
  const candidates = fs
    .readdirSync(releaseDir)
    .filter((name) => suffix.test(name))
    .map((name) => path.join(releaseDir, name))
    .sort((left, right) => fs.statSync(right).mtimeMs - fs.statSync(left).mtimeMs)
  return candidates[0] ?? ''
}

function extractZip(zip, destination) {
  fs.mkdirSync(destination, { recursive: true })
  if (process.platform === 'win32') {
    const tar = spawnSync('tar', ['-xf', zip, '-C', destination], { stdio: 'inherit' })
    if (tar.status === 0) return
    run('powershell', [
      '-NoProfile',
      '-Command',
      `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory(${quotePowerShell(zip)}, ${quotePowerShell(destination)})`,
    ])
    return
  }
  if (process.platform === 'darwin') {
    run('ditto', ['-x', '-k', zip, destination])
    return
  }
  const unzip = spawnSync('unzip', ['-q', '-o', zip, '-d', destination], { stdio: 'inherit' })
  if (unzip.status === 0) return
  run('python3', ['-m', 'zipfile', '-e', zip, destination])
}

function findExecutable(dir) {
  if (process.platform === 'win32') {
    const candidates = walkFiles(dir).filter(
      (file) =>
        path.basename(file).toLowerCase() === 'petition.exe' &&
        !file.includes(`${path.sep}resources${path.sep}`),
    )
    if (!candidates.length) throw new Error('解压目录中未找到 Petition.exe')
    return candidates[0]
  }
  const info = walkFiles(dir).find(
    (file) =>
      file.endsWith(`${path.sep}Petition.app${path.sep}Contents${path.sep}Info.plist`) &&
      !file.includes(`${path.sep}Frameworks${path.sep}`),
  )
  if (!info) throw new Error('解压目录中未找到 Petition.app')
  const app = path.resolve(path.dirname(info), '..')
  return path.join(app, 'Contents', 'MacOS', 'Petition')
}

function portableRoot(executable) {
  if (process.platform === 'darwin') {
    return path.resolve(path.dirname(executable), '..', '..', '..')
  }
  return path.dirname(executable)
}

function comparablePath(value) {
  let resolved = path.resolve(value)
  try {
    resolved = fs.realpathSync.native(resolved)
  } catch {
    /* 路径可能尚未创建 */
  }
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

async function waitForFile(file, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (fs.existsSync(file)) return true
    await timeout(200)
  }
  return fs.existsSync(file)
}

async function closeApp(app) {
  const closePromise = app.close().catch(() => undefined)
  const closed = await Promise.race([closePromise.then(() => true), timeout(8_000).then(() => false)])
  if (closed) return
  try {
    app.process().kill('SIGKILL')
  } catch {
    /* ignore */
  }
  await Promise.race([closePromise, timeout(3_000)])
}

function readCounts(file) {
  const db = new Database(file, { readonly: true })
  try {
    const tables = [
      'Users',
      'DictionaryClass',
      'DictionaryItem',
      'Clue',
      'Complaint',
      'ComplaintAttachment',
      'OperationLog',
    ]
    return {
      integrity: String(db.pragma('integrity_check', { simple: true })),
      counts: Object.fromEntries(
        tables.map((table) => [
          table,
          Number(db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count),
        ]),
      ),
    }
  } finally {
    db.close()
  }
}

function writeResult(result) {
  fs.mkdirSync(outputDir, { recursive: true })
  fs.writeFileSync(
    path.join(outputDir, 'portable.json'),
    `${JSON.stringify(result, null, 2)}\n`,
    'utf8',
  )
  const lines = [
    '# 绿色包便携数据目录验证',
    '',
    `- 结果：${result.ok ? '通过' : '失败'}`,
    `- 平台：${result.platform}-${result.arch}`,
    `- 标签：${result.label}`,
    `- 来源：${result.source}`,
    `- 期望数据目录：${result.expectedDataDir ?? '—'}`,
    `- 实际 userData：${result.actualUserDataDir ?? '—'}`,
    '',
    '| 检查项 | 结果 | 说明 |',
    '| --- | --- | --- |',
    ...result.checks.map(
      (item) =>
        `| ${item.name} | ${item.ok ? '通过' : '失败'} | ${String(item.detail).replace(/\|/g, '\\|')} |`,
    ),
    '',
  ]
  fs.writeFileSync(path.join(outputDir, 'portable.md'), lines.join('\n'), 'utf8')
}

let source = ''
let executable = ''
let expectedDataDir = ''
let actualUserDataDir = ''

try {
  fs.rmSync(runDir, { recursive: true, force: true })
  fs.mkdirSync(runDir, { recursive: true })

  const exeArg = arg('exe')
  const zipArg = arg('zip')
  const fromZip = Boolean(zipArg || (!exeArg && defaultZip()))
  source = zipArg ? path.resolve(zipArg) : exeArg ? path.resolve(exeArg) : defaultZip()
  if (!source) throw new Error('找不到绿色包，请传入 --zip 或 --exe')
  if (!fs.existsSync(source)) throw new Error(`绿色包不存在：${source}`)

  if (fromZip) {
    const extractDir = path.join(runDir, 'extract')
    extractZip(source, extractDir)
    executable = findExecutable(extractDir)
  } else if (source.endsWith('.app')) {
    executable = path.join(source, 'Contents', 'MacOS', 'Petition')
  } else {
    executable = source
  }
  if (!fs.existsSync(executable)) throw new Error(`可执行文件不存在：${executable}`)

  const portableDir = portableRoot(executable)
  expectedDataDir = path.join(portableDir, 'data')
  const dbFile = path.join(expectedDataDir, 'petition.db')
  if (fromZip) {
    check('压缩包初始不含 petition.db', !fs.existsSync(dbFile), dbFile)
  }

  const settingsFile = path.join(expectedDataDir, 'settings.json')
  check('绿色包包含默认 settings.json', fs.existsSync(settingsFile), settingsFile)
  if (fs.existsSync(settingsFile)) {
    const settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'))
    const relativeFields = ['dbPath', 'attachmentsDir', 'importDir', 'exportDir']
    check(
      '默认设置仅保存相对路径',
      relativeFields.every(
        (field) => typeof settings[field] === 'string' && !path.isAbsolute(settings[field]),
      ),
      JSON.stringify(Object.fromEntries(relativeFields.map((field) => [field, settings[field]]))),
    )
  }

  const isolatedHome = path.join(runDir, 'isolated-home')
  const isolatedAppData = path.join(isolatedHome, 'AppData', 'Roaming')
  const isolatedLocalAppData = path.join(isolatedHome, 'AppData', 'Local')
  fs.mkdirSync(isolatedAppData, { recursive: true })
  fs.mkdirSync(isolatedLocalAppData, { recursive: true })

  const env = { ...process.env }
  delete env['MALL_USER_DATA']
  delete env['PORTABLE_EXECUTABLE_DIR']
  delete env['PETITION_E2E']
  delete env['PETITION_E2E_IO']
  delete env['ELECTRON_RUN_AS_NODE']
  env['HOME'] = isolatedHome
  env['USERPROFILE'] = isolatedHome
  env['APPDATA'] = isolatedAppData
  env['LOCALAPPDATA'] = isolatedLocalAppData
  env['XDG_CONFIG_HOME'] = path.join(isolatedHome, '.config')
  env['ELECTRON_DISABLE_SECURITY_WARNINGS'] = 'true'

  const app = await electron.launch({ executablePath: executable, args: [], env })
  try {
    const page = await app.firstWindow({ timeout: 30_000 })
    await page.waitForLoadState('domcontentloaded')
    await page.waitForFunction(() => Boolean(window.api), null, { timeout: 30_000 })
    actualUserDataDir = String(await app.evaluate(({ app }) => app.getPath('userData')))
  } finally {
    await closeApp(app)
  }

  check(
    'userData 指向解压目录内的 data',
    comparablePath(actualUserDataDir) === comparablePath(expectedDataDir),
    `${actualUserDataDir} ← 期望 ${expectedDataDir}`,
  )
  check('首次启动已生成 petition.db', await waitForFile(dbFile, 5_000), dbFile)

  const leakedDatabases = walkFiles(isolatedHome).filter(
    (file) => path.basename(file).toLowerCase() === 'petition.db',
  )
  check('没有写入隔离的用户目录', leakedDatabases.length === 0, leakedDatabases.join(', '))

  if (fs.existsSync(dbFile)) {
    const database = readCounts(dbFile)
    check('数据库完整性检查', database.integrity === 'ok', database.integrity)
    const expected = {
      Users: 1,
      DictionaryClass: 17,
      DictionaryItem: 94,
      Clue: 0,
      Complaint: 0,
      ComplaintAttachment: 0,
      OperationLog: 0,
    }
    for (const [table, count] of Object.entries(expected)) {
      check(
        `${table} 初始数量`,
        database.counts[table] === count,
        `${database.counts[table]}（期望 ${count}）`,
      )
    }
  }
} catch (error) {
  check('便携目录验证执行', false, error instanceof Error ? error.message : String(error))
}

const result = {
  generatedAt: new Date().toISOString(),
  ok: failures.length === 0,
  label:
    arg('label') ??
    (process.platform === 'win32' ? 'Windows' : process.platform === 'darwin' ? 'macOS' : 'Linux'),
  platform: process.platform,
  arch: process.arch,
  source,
  executable,
  expectedDataDir,
  actualUserDataDir,
  checks,
  failures,
}
writeResult(result)

if (result.ok) {
  fs.rmSync(runDir, { recursive: true, force: true })
} else {
  console.error(`[portable-check] 失败，现场保留在 ${runDir}`)
  process.exitCode = 1
}
