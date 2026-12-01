/**
 * 生成 Windows 绿色版压缩包：解压后 Petition.exe + data/ 同目录。
 * data 带演示库、附件、默认 settings；整个文件夹拷走即可迁移。
 * 依赖：release/ 下已有 electron-builder 产出的 *portable.exe（CI 的 Windows 作业负责构建）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const root = process.cwd()
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const version = pkg.version
const release = path.join(root, 'release')
const portableExe = fs
  .readdirSync(release)
  .filter((f) => f.toLowerCase().endsWith('portable.exe'))
  .map((f) => path.join(release, f))[0]
const unpacked = path.join(release, 'win-unpacked')
if (!portableExe && !fs.existsSync(path.join(unpacked, 'Petition.exe'))) {
  console.error('[portable-win] 找不到 *portable.exe 或 win-unpacked/Petition.exe，请先执行 electron-builder --win')
  process.exit(1)
}

const folderName = `Petition-${version}-win-x64-portable`
const stageRoot = path.join(release, '.portable-win-stage')
fs.rmSync(stageRoot, { recursive: true, force: true })
const stage = path.join(stageRoot, folderName)
fs.mkdirSync(stage, { recursive: true })

if (portableExe) {
  fs.copyFileSync(portableExe, path.join(stage, 'Petition.exe'))
} else {
  // 没有单文件 portable.exe 时，用 win-unpacked 整目录作为绿色版
  fs.cpSync(unpacked, stage, { recursive: true })
}

const dataDir = path.join(stage, 'data')
fs.mkdirSync(dataDir, { recursive: true })
const seedDb = path.join(root, 'resources', 'seed', 'petition.db')
if (fs.existsSync(seedDb)) fs.copyFileSync(seedDb, path.join(dataDir, 'petition.db'))
const seedAttachments = path.join(root, 'resources', 'seed', 'Attachments')
if (fs.existsSync(seedAttachments)) {
  fs.cpSync(seedAttachments, path.join(dataDir, 'Attachments'), { recursive: true })
}
fs.writeFileSync(
  path.join(dataDir, 'settings.json'),
  JSON.stringify(
    {
      dbPath: 'petition.db',
      attachmentsDir: 'Attachments',
    importDir: 'Attachments/导入',
    exportDir: 'Attachments/导出',
      letterSlaDays: 60,
      clueSlaDays: 60,
      soonDays: 15,
      disposeDays: 180,
      allowUnlinkClue: true,
    },
    null,
    2,
  ) + '\n',
)
fs.writeFileSync(
  path.join(stage, 'README.txt'),
  [
    '审查调查工作平台 · Windows 绿色版',
    '',
    '1. 解压整个文件夹，不要只把 Petition.exe 拖出来；',
    '2. 双击 Petition.exe 即可使用；',
    '3. 所有数据都在旁边的 data 文件夹里（petition.db、Attachments），',
    '   整个文件夹拷到 U 盘或另一台 Windows 电脑就能继续用；',
    '4. 若被杀毒软件拦截，请添加信任或允许运行。',
    '',
  ].join('\r\n'),
)

const zip = path.join(release, `${folderName}.zip`)
fs.rmSync(zip, { force: true })
const isWin = process.platform === 'win32'
const hasZip = spawnSync('sh', ['-c', 'command -v zip'], { stdio: 'ignore' }).status === 0
const res = isWin
  ? spawnSync(
      'powershell',
      ['-NoProfile', '-Command', `Compress-Archive -LiteralPath '${stage}' -DestinationPath '${zip}' -Force`],
      { stdio: 'inherit' },
    )
  : hasZip
    ? spawnSync('zip', ['-qry', zip, folderName], { cwd: stageRoot, stdio: 'inherit' })
    : spawnSync('python3', ['-m', 'zipfile', '-c', zip, folderName], { cwd: stageRoot, stdio: 'inherit' })
if (res.status !== 0) {
  console.error('[portable-win] 压缩失败')
  process.exit(res.status ?? 1)
}
fs.rmSync(stageRoot, { recursive: true, force: true })
const bytes = fs.statSync(zip).size
console.log(`[portable-win] ${zip} (${(bytes / 1024 / 1024).toFixed(1)} MB)`)
