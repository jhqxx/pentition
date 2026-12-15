#!/usr/bin/env node
/**
 * 正式版本升级回归：
 * 1. 从 GitHub Releases 找到低于当前版本的最近一个正式版，下载并启动旧版；
 * 2. 旧版写入信访件、多人对象、附件与自定义设置；
 * 3. 用同一数据目录启动当前版本，校验数据/附件/设置完整；
 * 4. 新版继续新增、编辑、导出、备份，最后做数据库完整性与日志检查。
 */
import { _electron as electron } from '@playwright/test'
import Database from 'better-sqlite3'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const root = process.cwd()
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const currentVersion = String(pkg.version)
const currentTag = `v${currentVersion}`
const outputDir = path.join(root, 'test-results', 'upgrade')

function arg(name) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const fromTagArg = arg('from-tag') ?? process.env['UPGRADE_FROM_TAG']
const oldExeArg = arg('old-exe') ?? process.env['UPGRADE_OLD_EXE']
const newExeArg = arg('new-exe') ?? process.env['UPGRADE_NEW_EXE']

const checks = []
const failures = []
let resolvedFromTag = null

function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail: String(detail) })
  if (!ok) failures.push(detail ? `${name}：${detail}` : name)
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

function assert(name, condition, detail = '') {
  check(name, condition, detail)
  if (!condition) throw new Error(detail ? `${name}：${detail}` : name)
}

function sha256(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

function timeout(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    timer.unref?.()
  })
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command} 退出码 ${result.status}`)
}

function cleanEnv(extra) {
  const env = { ...process.env }
  delete env['ELECTRON_RUN_AS_NODE']
  delete env['PETITION_E2E']
  delete env['PETITION_E2E_IO']
  Object.assign(env, extra)
  return env
}

function defaultPassword() {
  if (process.env['PETITION_ADMIN_PASSWORD']) return process.env['PETITION_ADMIN_PASSWORD']
  const seed = JSON.parse(
    fs.readFileSync(path.join(root, 'src', 'main', 'seed', 'petition-seed.json'), 'utf8'),
  )
  const admin = (seed.users ?? []).find((user) => user.Username === 'admin')
  if (!admin?.Password) throw new Error('无法从种子数据读取管理员默认密码')
  return String(admin.Password)
}

function repoSlug() {
  if (process.env['GITHUB_REPOSITORY']) return process.env['GITHUB_REPOSITORY']
  const remote = spawnSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' })
  const url = (remote.stdout ?? '').trim()
  const match = url.match(/github\.com[:/]([^/]+\/[^/.]+)(?:\.git)?$/)
  if (!match) throw new Error(`无法识别 GitHub 仓库：${url || '（空）'}`)
  return match[1]
}

async function githubJson(url) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'petition-upgrade-test',
  }
  if (process.env['GITHUB_TOKEN']) headers.Authorization = `Bearer ${process.env['GITHUB_TOKEN']}`
  const response = await fetch(url, { headers })
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status}：${url}`)
  }
  return response.json()
}

function parseVersion(tag) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(tag ?? ''))
  return match ? match.slice(1).map(Number) : null
}

function compareVersion(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] - right[index]
  }
  return 0
}

async function resolveRelease() {
  const repo = repoSlug()
  if (fromTagArg) {
    const release = await githubJson(
      `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(fromTagArg)}`,
    )
    return { repo, release }
  }
  const releases = await githubJson(
    `https://api.github.com/repos/${repo}/releases?per_page=100`,
  )
  const current = parseVersion(currentVersion)
  const candidates = (Array.isArray(releases) ? releases : [])
    .filter((release) => !release.draft && !release.prerelease)
    .map((release) => ({ release, version: parseVersion(release.tag_name) }))
    .filter(
      (item) =>
        item.version &&
        current &&
        compareVersion(item.version, current) < 0 &&
        item.release.assets?.some((asset) => isCompatibleAsset(asset.name)),
    )
    .sort((left, right) => compareVersion(right.version, left.version))
  return { repo, release: candidates[0]?.release ?? null }
}

function isCompatibleAsset(name) {
  if (process.platform === 'win32') return /-win-x64-portable\.zip$/i.test(name)
  if (process.platform === 'darwin') {
    return /-mac-arm64-portable\.zip$/i.test(name) || /-arm64\.dmg$/i.test(name)
  }
  return false
}

function pickAsset(release) {
  const assets = release?.assets ?? []
  if (process.platform === 'win32') {
    return assets.find((asset) => /-win-x64-portable\.zip$/i.test(asset.name)) ?? null
  }
  if (process.platform === 'darwin') {
    return (
      assets.find((asset) => /-mac-arm64-portable\.zip$/i.test(asset.name)) ??
      assets.find((asset) => /-arm64\.dmg$/i.test(asset.name)) ??
      null
    )
  }
  return null
}

async function downloadAsset(repo, release, asset) {
  const cacheDir = path.join(root, '.cache', 'upgrade', release.tag_name)
  fs.mkdirSync(cacheDir, { recursive: true })
  const target = path.join(cacheDir, asset.name)
  if (fs.existsSync(target) && (!asset.size || fs.statSync(target).size === asset.size)) {
    console.log(`[upgrade] 复用已下载旧版：${target}`)
    return target
  }
  console.log(`[upgrade] 下载 ${release.tag_name} / ${asset.name} ...`)
  const temp = `${target}.download`
  const headers = {
    Accept: 'application/octet-stream',
    'User-Agent': 'petition-upgrade-test',
  }
  if (process.env['GITHUB_TOKEN']) headers.Authorization = `Bearer ${process.env['GITHUB_TOKEN']}`
  const curlArgs = ['-fL', '--retry', '3', '--retry-delay', '2', '-o', temp, '-A', headers['User-Agent']]
  if (headers.Authorization) curlArgs.push('-H', `Authorization: ${headers.Authorization}`)
  curlArgs.push(asset.browser_download_url)
  const curl = spawnSync('curl', curlArgs, { stdio: 'inherit' })
  if (curl.error || curl.status !== 0) {
    const response = await fetch(asset.browser_download_url, { headers, redirect: 'follow' })
    if (!response.ok || !response.body) {
      throw new Error(`下载失败 ${response.status}：${asset.browser_download_url}`)
    }
    await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(temp))
  }
  if (asset.size && fs.statSync(temp).size !== asset.size) {
    fs.rmSync(temp, { force: true })
    throw new Error(`下载文件大小不一致：${asset.name}`)
  }
  fs.renameSync(temp, target)
  return target
}

function extractZip(zip, destination) {
  fs.mkdirSync(destination, { recursive: true })
  if (process.platform === 'win32') {
    const quote = (value) => `'${String(value).replace(/'/g, "''")}'`
    const tar = spawnSync('tar', ['-xf', zip, '-C', destination], { stdio: 'inherit' })
    if (tar.status === 0) return
    run('powershell', [
      '-NoProfile',
      '-Command',
      `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory(${quote(zip)}, ${quote(destination)})`,
    ])
    return
  }
  const unzip = spawnSync('unzip', ['-q', '-o', zip, '-d', destination], { stdio: 'inherit' })
  if (unzip.status === 0) return
  run('python3', ['-m', 'zipfile', '-e', zip, destination])
}

function extractDmg(dmg, destination) {
  fs.mkdirSync(destination, { recursive: true })
  const mount = fs.mkdtempSync(path.join(os.tmpdir(), 'petition-dmg-'))
  try {
    run('hdiutil', ['attach', '-nobrowse', '-readonly', '-mountpoint', mount, dmg])
    const apps = fs.readdirSync(mount).filter((name) => name.endsWith('.app'))
    if (!apps.length) throw new Error('dmg 中未找到 .app')
    fs.cpSync(path.join(mount, apps[0]), path.join(destination, apps[0]), {
      recursive: true,
      verbatimSymlinks: true,
    })
  } finally {
    spawnSync('hdiutil', ['detach', mount, '-force'], { stdio: 'ignore' })
    fs.rmSync(mount, { recursive: true, force: true })
  }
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

function resolveExecutable(dir) {
  if (process.platform === 'win32') {
    const candidates = walkFiles(dir).filter(
      (file) => path.basename(file).toLowerCase() === 'petition.exe',
    )
    const found = candidates.find((file) => file.includes(`${path.sep}resources${path.sep}`) === false)
    if (!found) throw new Error('旧版压缩包中未找到 Petition.exe')
    return found
  }
  const apps = []
  const scan = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory() && entry.name.endsWith('.app')) apps.push(full)
      else if (entry.isDirectory()) scan(full)
    }
  }
  scan(dir)
  if (!apps.length) throw new Error('旧版压缩包中未找到 .app')
  return path.join(apps[0], 'Contents', 'MacOS', 'Petition')
}

async function prepareOldExecutable(release) {
  if (oldExeArg) {
    const resolved = path.resolve(oldExeArg)
    if (!fs.existsSync(resolved)) throw new Error(`--old-exe 不存在：${resolved}`)
    return resolved.endsWith('.app')
      ? path.join(resolved, 'Contents', 'MacOS', 'Petition')
      : resolved
  }
  const asset = pickAsset(release)
  if (!asset) {
    throw new Error(`旧版 ${release.tag_name} 没有适配 ${process.platform} 的绿色版资产`)
  }
  const repo = repoSlug()
  const downloaded = await downloadAsset(repo, release, asset)
  const extractDir = fs.mkdtempSync(path.join(os.tmpdir(), 'petition-old-app-'))
  if (asset.name.toLowerCase().endsWith('.zip')) extractZip(downloaded, extractDir)
  else if (asset.name.toLowerCase().endsWith('.dmg')) extractDmg(downloaded, extractDir)
  else throw new Error(`不支持的旧版资产格式：${asset.name}`)
  return resolveExecutable(extractDir)
}

function resolveNewExecutable() {
  if (newExeArg) {
    const resolved = path.resolve(newExeArg)
    if (!fs.existsSync(resolved)) throw new Error(`--new-exe 不存在：${resolved}`)
    return resolved.endsWith('.app')
      ? path.join(resolved, 'Contents', 'MacOS', 'Petition')
      : resolved
  }
  const dev = path.join(root, 'out', 'main', 'index.js')
  if (fs.existsSync(dev)) return dev
  throw new Error('找不到新版可执行文件，请先执行 pnpm build 或传入 --new-exe')
}

async function launchApp(executable, env) {
  const options = executable.endsWith('.js')
    ? { args: [executable], env }
    : { executablePath: executable, args: [], env }
  const app = await electron.launch(options)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.waitForFunction(() => Boolean(window.api), null, { timeout: 20_000 })
  return { app, page }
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

function checkDatabase(file, label) {
  const db = new Database(file, { readonly: true })
  try {
    const integrity = db.pragma('integrity_check', { simple: true })
    assert(`${label} integrity_check`, integrity === 'ok', String(integrity))
    return db
  } finally {
    db.close()
  }
}

function writeResult(result) {
  fs.mkdirSync(outputDir, { recursive: true })
  fs.writeFileSync(
    path.join(outputDir, 'upgrade-result.json'),
    `${JSON.stringify(result, null, 2)}\n`,
    'utf8',
  )
  const lines = [
    '# 版本升级测试报告',
    '',
    `- 结果：${result.ok ? (result.skipped ? '跳过' : '通过') : '失败'}`,
    `- 当前版本：${result.currentVersion}`,
    `- 升级来源：${result.fromTag ?? '—'}`,
    `- 平台：${result.platform}-${result.arch}`,
    `- 旧版程序：${result.oldApp ?? '—'}`,
    `- 新版程序：${result.newApp ?? '—'}`,
    `- 生成时间：${result.generatedAt}`,
    '',
  ]
  if (result.reason) lines.push(`> ${result.reason}`, '')
  if (result.checks.length) {
    lines.push('## 检查项', '', '| 检查项 | 结果 | 说明 |', '| --- | --- | --- |')
    for (const item of result.checks) {
      lines.push(
        `| ${item.name} | ${item.ok ? '通过' : '失败'} | ${String(item.detail).replace(/\|/g, '\\|')} |`,
      )
    }
    lines.push('')
  }
  if (result.failures.length) {
    lines.push('## 失败项', '', ...result.failures.map((item) => `- ${item}`), '')
  }
  fs.writeFileSync(path.join(outputDir, 'upgrade.md'), lines.join('\n'), 'utf8')
}

async function main() {
  if (process.platform !== 'win32' && process.platform !== 'darwin') {
    const result = {
      generatedAt: new Date().toISOString(),
      ok: true,
      skipped: true,
      reason: '升级测试仅支持 Windows 与 macOS 绿色版',
      currentVersion,
      fromTag: null,
      platform: process.platform,
      arch: process.arch,
      oldApp: null,
      newApp: null,
      checks,
      failures,
    }
    writeResult(result)
    return
  }

  const { release } = await resolveRelease()
  if (!release) {
    const result = {
      generatedAt: new Date().toISOString(),
      ok: true,
      skipped: true,
      reason: `未找到低于 ${currentTag} 的正式版本（首次发布无需升级测试）`,
      currentVersion,
      fromTag: null,
      platform: process.platform,
      arch: process.arch,
      oldApp: null,
      newApp: null,
      checks,
      failures,
    }
    writeResult(result)
    console.log(`[upgrade] ${result.reason}`)
    return
  }

  const fromTag = release.tag_name
  resolvedFromTag = fromTag
  const oldApp = await prepareOldExecutable(release)
  const newApp = resolveNewExecutable()
  console.log(`[upgrade] 旧版 ${fromTag}：${oldApp}`)
  console.log(`[upgrade] 新版 ${currentVersion}：${newApp}`)

  const runDir = path.join(
    outputDir,
    `${new Date().toISOString().replace(/[:.]/g, '-')}-${fromTag}-to-${currentTag}`,
  )
  const dataDir = path.join(runDir, 'data')
  fs.mkdirSync(dataDir, { recursive: true })

  const attachmentSource = path.join(runDir, 'upgrade-proof.txt')
  const attachmentContent = 'petition upgrade attachment v1\n'
  fs.writeFileSync(attachmentSource, attachmentContent)
  const attachmentHash = sha256(attachmentSource)
  const password = defaultPassword()

  const old = await launchApp(
    oldApp,
    cleanEnv({
      MALL_USER_DATA: dataDir,
      ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
    }),
  )
  let oldResult
  try {
    oldResult = await old.page.evaluate(
      async ({ password, attachmentPath, attachmentSize }) => {
        const api = window.api
        const login = await api.auth.login({ username: 'admin', password })
        if (!login?.ok) throw new Error(`旧版登录失败：${login?.error ?? 'unknown'}`)
        const saved = await api.complaints.save({
          isNew: true,
          data: {
            OriginalCode: 'XF-UPGRADE-OLD',
            Category: '信访件',
            ClueSource: '基层报送',
            ReceiveTime: '2026-01-02 03:04:05',
            TargetType: '个人',
            TargetName: '升级测试对象',
            ProblemSummary: '升级前写入的问题摘要',
            ReportForm: '实名',
            IsCompleted: '否',
            IsOverdue: '否',
            DisposeMethod: '谈话函询',
            DisposeForm: '第一种形态',
            DisposeResult: '给予谈话提醒后了结',
            MainHandler: '升级前主办',
            Targets: [
              {
                TargetType: '个人',
                TargetName: '升级测试对象',
                IdCard: '110101199001011234',
              },
              {
                TargetType: '个人',
                TargetName: '升级第二对象',
              },
            ],
          },
        })
        if (!saved?.ok) throw new Error(`旧版保存信访件失败：${saved?.error ?? 'unknown'}`)
        const attached = await api.attachments.add({
          code: 'XF-UPGRADE-OLD',
          files: [
            {
              path: attachmentPath,
              name: 'upgrade-proof.txt',
              size: attachmentSize,
              type: 'TXT',
            },
          ],
        })
        if (!attached?.ok) throw new Error(`旧版上传附件失败：${attached?.error ?? 'unknown'}`)
        const settings = await api.settings.save({
          dbPath: 'petition.db',
          attachmentsDir: 'Attachments',
          importDir: 'Attachments/导入',
          exportDir: 'Attachments/导出',
          letterSlaDays: 61,
          clueSlaDays: 62,
          soonDays: 11,
          disposeDays: 181,
          allowUnlinkClue: false,
        })
        if (!settings?.ok) throw new Error(`旧版保存设置失败：${settings?.error ?? 'unknown'}`)
        return {
          saved: saved.data,
          attachmentIds: attached.data,
          settings: settings.data,
        }
      },
      {
        password,
        attachmentPath: attachmentSource,
        attachmentSize: Buffer.byteLength(attachmentContent),
      },
    )
  } finally {
    await closeApp(old.app)
  }
  assert('旧版写入信访件与附件', Boolean(oldResult.saved), String(oldResult.saved))

  const oldDbFile = path.join(dataDir, 'petition.db')
  checkDatabase(oldDbFile, '旧版数据库')
  const oldDb = new Database(oldDbFile, { readonly: true })
  let oldAttachmentPath = ''
  try {
    const row = oldDb
      .prepare('SELECT FilePath FROM ComplaintAttachment WHERE OriginalCode = ?')
      .get('XF-UPGRADE-OLD')
    assert('旧版附件记录已落库', Boolean(row?.FilePath), String(row?.FilePath ?? ''))
    oldAttachmentPath = path.isAbsolute(row.FilePath)
      ? row.FilePath
      : path.join(dataDir, row.FilePath)
  } finally {
    oldDb.close()
  }
  assert('旧版附件文件存在', fs.existsSync(oldAttachmentPath), oldAttachmentPath)
  assert('旧版附件 SHA256 记录', sha256(oldAttachmentPath) === attachmentHash)

  const ioFile = path.join(runDir, 'e2e-io.json')
  const backupParent = path.join(runDir, 'backup-parent')
  fs.mkdirSync(backupParent, { recursive: true })
  fs.writeFileSync(
    ioFile,
    `${JSON.stringify(
      {
        openDialog: [{ canceled: false, filePaths: [backupParent] }],
        messageBox: [],
        openPath: [],
        events: [],
      },
      null,
      2,
    )}\n`,
    'utf8',
  )

  const upgraded = await launchApp(
    newApp,
    cleanEnv({
      MALL_USER_DATA: dataDir,
      PETITION_E2E: '1',
      PETITION_E2E_IO: ioFile,
      ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
    }),
  )
  let newResult
  try {
    newResult = await upgraded.page.evaluate(async ({ password }) => {
      const api = window.api
      const login = await api.auth.login({ username: 'admin', password })
      if (!login?.ok) throw new Error(`新版登录失败：${login?.error ?? 'unknown'}`)

      const oldDetail = await api.complaints.get('XF-UPGRADE-OLD')
      if (!oldDetail?.ok) throw new Error(`新版读取旧数据失败：${oldDetail?.error ?? 'unknown'}`)
      const attachments = await api.attachments.list('XF-UPGRADE-OLD')
      if (!attachments?.ok) throw new Error(`新版读取附件失败：${attachments?.error ?? 'unknown'}`)
      const settings = await api.settings.get()
      if (!settings?.ok) throw new Error(`新版读取设置失败：${settings?.error ?? 'unknown'}`)

      const updatedData = {
        ...oldDetail.data,
        MainHandler: '升级后主办',
        DisposeStatus: '办理中',
        Targets: [
          {
            TargetType: '个人',
            TargetName: '升级测试对象',
            IdCard: '110101199001011234',
          },
          {
            TargetType: '个人',
            TargetName: '升级第二对象',
          },
        ],
      }
      const updated = await api.complaints.handle(updatedData)
      if (!updated?.ok) throw new Error(`新版编辑旧数据失败：${updated?.error ?? 'unknown'}`)
      const updatedDetail = await api.complaints.get('XF-UPGRADE-OLD')
      if (!updatedDetail?.ok) {
        throw new Error(`新版回读更新后数据失败：${updatedDetail?.error ?? 'unknown'}`)
      }

      const created = await api.complaints.save({
        isNew: true,
        data: {
          OriginalCode: 'XF-UPGRADE-NEW',
          Category: '信访件',
          ClueSource: '基层报送',
          ReceiveTime: '2026-02-03 04:05:06',
          TargetType: '个人',
          TargetName: '升级后新增对象',
          ProblemSummary: '升级后新增的问题摘要',
          ReportForm: '实名',
          IsCompleted: '否',
          IsOverdue: '否',
          MainHandler: '新版主办',
        },
      })
      if (!created?.ok) throw new Error(`新版新增失败：${created?.error ?? 'unknown'}`)

      const exported = await api.exports.complaints({
        codes: ['XF-UPGRADE-OLD'],
        columns: ['原始编号', '姓名'],
        category: '1',
      })
      if (!exported?.ok) throw new Error(`新版导出失败：${exported?.error ?? 'unknown'}`)

      const backup = await api.backup.create()
      if (!backup?.ok) throw new Error(`新版备份失败：${backup?.error ?? 'unknown'}`)

      return {
        oldDetail: oldDetail.data,
        updatedDetail: updatedDetail.data,
        attachments: attachments.data,
        settings: settings.data,
        updated: updated.data,
        created: created.data,
        exported: exported.data,
        backup: backup.data,
      }
    }, { password })
  } finally {
    await closeApp(upgraded.app)
  }

  assert(
    '旧版信访件字段保留',
    newResult.updatedDetail?.ProblemSummary === '升级前写入的问题摘要' &&
      newResult.updatedDetail?.TargetName === '升级测试对象' &&
      newResult.updatedDetail?.MainHandler === '升级后主办',
    `MainHandler=${newResult.updatedDetail?.MainHandler}`,
  )
  assert(
    '旧版对象已迁移到子表',
    Array.isArray(newResult.oldDetail?.Targets) &&
      newResult.oldDetail.Targets.some((item) => item.TargetName === '升级测试对象'),
    `Targets=${newResult.oldDetail?.Targets?.length ?? 0}`,
  )
  assert(
    '新版多对象保存成功',
    Array.isArray(newResult.updatedDetail?.Targets) &&
      newResult.updatedDetail.Targets.length === 2,
    `Targets=${newResult.updatedDetail?.Targets?.length ?? 0}`,
  )
  assert(
    '旧版附件记录保留',
    Array.isArray(newResult.attachments) &&
      newResult.attachments.some((item) => item.FileName === 'upgrade-proof.txt'),
    `count=${newResult.attachments?.length ?? 0}`,
  )
  assert(
    '旧版自定义设置保留',
    newResult.settings?.letterSlaDays === 61 &&
      newResult.settings?.clueSlaDays === 62 &&
      newResult.settings?.soonDays === 11 &&
      newResult.settings?.disposeDays === 181 &&
      newResult.settings?.allowUnlinkClue === false,
    JSON.stringify({
      letterSlaDays: newResult.settings?.letterSlaDays,
      clueSlaDays: newResult.settings?.clueSlaDays,
      soonDays: newResult.settings?.soonDays,
      disposeDays: newResult.settings?.disposeDays,
      allowUnlinkClue: newResult.settings?.allowUnlinkClue,
    }),
  )
  assert('新版数据目录正确', newResult.settings?.userData === dataDir, String(newResult.settings?.userData))
  assert('新版编辑成功', newResult.updated === 'XF-UPGRADE-OLD', String(newResult.updated))
  assert('新版新增成功', newResult.created === 'XF-UPGRADE-NEW', String(newResult.created))
  assert(
    '新版导出文件存在',
    Boolean(newResult.exported) && fs.existsSync(newResult.exported),
    String(newResult.exported),
  )
  assert(
    '新版备份文件存在',
    Boolean(newResult.backup?.path) &&
      fs.existsSync(path.join(newResult.backup.path, 'petition.db')) &&
      fs.existsSync(path.join(newResult.backup.path, 'backup.json')),
    String(newResult.backup?.path),
  )
  assert(
    '新版备份保存到所选目录',
    String(newResult.backup?.path ?? '').startsWith(backupParent),
    String(newResult.backup?.path),
  )

  const finalDbFile = path.join(dataDir, 'petition.db')
  checkDatabase(finalDbFile, '升级后数据库')
  const finalDb = new Database(finalDbFile, { readonly: true })
  try {
    const oldRow = finalDb
      .prepare('SELECT MainHandler, ProblemSummary FROM Complaint WHERE OriginalCode = ?')
      .get('XF-UPGRADE-OLD')
    const newRow = finalDb
      .prepare('SELECT OriginalCode, MainHandler FROM Complaint WHERE OriginalCode = ?')
      .get('XF-UPGRADE-NEW')
    const attachmentRow = finalDb
      .prepare('SELECT FilePath FROM ComplaintAttachment WHERE OriginalCode = ?')
      .get('XF-UPGRADE-OLD')
    const targetCount = finalDb
      .prepare('SELECT COUNT(*) AS n FROM ComplaintTarget WHERE RecordCode = ?')
      .get('XF-UPGRADE-OLD')
    assert(
      '升级后旧记录仍可读且已更新',
      oldRow?.MainHandler === '升级后主办' && oldRow?.ProblemSummary === '升级前写入的问题摘要',
      JSON.stringify(oldRow),
    )
    assert('升级后新记录已落库', newRow?.MainHandler === '新版主办', JSON.stringify(newRow))
    assert('升级后多人对象数量正确', Number(targetCount?.n) === 2, `n=${targetCount?.n}`)
    assert('升级后附件路径仍有效', Boolean(attachmentRow?.FilePath), String(attachmentRow?.FilePath))
  } finally {
    finalDb.close()
  }
  assert('升级后附件文件仍存在', fs.existsSync(oldAttachmentPath), oldAttachmentPath)
  assert('升级后附件内容未变化', sha256(oldAttachmentPath) === attachmentHash)

  const backupDbFile = path.join(newResult.backup.path, 'petition.db')
  checkDatabase(backupDbFile, '备份数据库')

  const logsDir = path.join(dataDir, 'logs')
  const logFiles = walkFiles(logsDir).filter((file) => file.endsWith('.log'))
  const fatalLines = logFiles.flatMap((file) =>
    fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.includes('[fatal]'))
      .map((line) => `${path.basename(file)}: ${line}`),
  )
  assert('升级日志无 [fatal]', fatalLines.length === 0, fatalLines.join('; '))

  const settingsFile = path.join(dataDir, 'settings.json')
  const settingsJson = JSON.parse(fs.readFileSync(settingsFile, 'utf8'))
  assert(
    '设置文件写入相对路径',
    settingsJson.dbPath === 'petition.db' &&
      settingsJson.attachmentsDir === 'Attachments' &&
      settingsJson.allowUnlinkClue === false,
    JSON.stringify(settingsJson),
  )

  writeResult({
    generatedAt: new Date().toISOString(),
    ok: failures.length === 0,
    skipped: false,
    currentVersion,
    fromTag,
    platform: process.platform,
    arch: process.arch,
    oldApp,
    newApp,
    dataDir,
    checks,
    failures,
  })
}

try {
  await main()
  if (failures.length) process.exitCode = 1
} catch (error) {
  check('升级测试执行', false, error instanceof Error ? error.message : String(error))
  writeResult({
    generatedAt: new Date().toISOString(),
    ok: false,
    skipped: false,
    currentVersion,
    fromTag: resolvedFromTag ?? fromTagArg ?? null,
    platform: process.platform,
    arch: process.arch,
    oldApp: oldExeArg ?? null,
    newApp: newExeArg ?? null,
    checks,
    failures,
  })
  process.exitCode = 1
}
