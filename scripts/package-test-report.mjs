#!/usr/bin/env node
/**
 * 把 test-results 里的报告产物打成可上传/可附加到 GitHub Release 的 zip。
 * 不包含 e2e-data、e2e-artifacts 等原始测试数据，避免报告包过大。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { spawnSync } from 'node:child_process'

const root = process.cwd()
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const version = pkg.version

function arg(name) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const label =
  arg('label') ??
  (process.platform === 'win32' ? 'Windows' : process.platform === 'darwin' ? 'macOS' : 'Linux')
const source = path.join(root, 'test-results')
if (!fs.existsSync(source)) {
  console.error('[report-package] 找不到 test-results，请先运行测试与报告生成')
  process.exit(1)
}

const stageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'petition-report-'))
const folderName = `Petition-Test-Report-${version}-${label}`
const stage = path.join(stageRoot, folderName)
fs.mkdirSync(stage, { recursive: true })

const files = [
  'summary.json',
  'summary.md',
  'index.html',
  'unit-results.json',
  'unit-junit.xml',
  'ipc-hits.json',
  'e2e-results.json',
  'e2e-junit.xml',
  'e2e-hits.json',
]
for (const name of files) {
  const from = path.join(source, name)
  if (fs.existsSync(from)) fs.copyFileSync(from, path.join(stage, name))
}

for (const dir of ['coverage', 'e2e-html', 'contracts']) {
  const from = path.join(source, dir)
  if (fs.existsSync(from)) fs.cpSync(from, path.join(stage, dir), { recursive: true })
}

const upgradeDir = path.join(source, 'upgrade')
if (fs.existsSync(upgradeDir)) {
  const target = path.join(stage, 'upgrade')
  fs.mkdirSync(target, { recursive: true })
  for (const name of ['upgrade-result.json', 'upgrade.md']) {
    const from = path.join(upgradeDir, name)
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(target, name))
  }
}

const portableDir = path.join(source, 'portable')
if (fs.existsSync(portableDir)) {
  const target = path.join(stage, 'portable')
  fs.mkdirSync(target, { recursive: true })
  for (const name of ['portable.json', 'portable.md']) {
    const from = path.join(portableDir, name)
    if (fs.existsSync(from)) fs.copyFileSync(from, path.join(target, name))
  }
}

const releaseDir = path.join(root, 'release')
fs.mkdirSync(releaseDir, { recursive: true })
const zip = path.join(releaseDir, `${folderName}.zip`)
fs.rmSync(zip, { force: true })

let result
if (process.platform === 'win32') {
  result = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -LiteralPath '${stage}' -DestinationPath '${zip}' -Force`,
    ],
    { stdio: 'inherit' },
  )
} else {
  const hasZip = spawnSync('sh', ['-c', 'command -v zip'], { stdio: 'ignore' }).status === 0
  result = hasZip
    ? spawnSync('zip', ['-qry', zip, folderName], { cwd: stageRoot, stdio: 'inherit' })
    : spawnSync('python3', ['-m', 'zipfile', '-c', zip, folderName], { cwd: stageRoot, stdio: 'inherit' })
}

fs.rmSync(stageRoot, { recursive: true, force: true })
if (result.error || result.status !== 0) {
  console.error('[report-package] 压缩失败')
  process.exit(result.status ?? 1)
}
const bytes = fs.statSync(zip).size
console.log(`[report-package] ${zip} (${(bytes / 1024 / 1024).toFixed(2)} MB)`)
