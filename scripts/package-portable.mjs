/**
 * 生成 macOS 绿色版压缩包：解压后目录里就是 Petition.app + data/。
 * data 里带演示数据库、附件和默认 settings，双击即可用，整包拷走即可迁移。
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const root = process.cwd()
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const version = pkg.version
const product = 'Petition'
const appDir = path.join(root, 'release', 'mac-arm64', `${product}.app`)
if (!fs.existsSync(appDir)) {
  console.error(`[portable] 找不到 ${appDir}，请先执行 electron-builder --mac --arm64`)
  process.exit(1)
}

const stageRoot = path.join(root, 'release', '.portable-stage')
fs.rmSync(stageRoot, { recursive: true, force: true })
const folderName = `${product}-${version}-mac-arm64`
const stage = path.join(stageRoot, folderName)
fs.mkdirSync(stage, { recursive: true })

fs.cpSync(appDir, path.join(stage, `${product}.app`), { recursive: true, verbatimSymlinks: true })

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
  path.join(stage, '使用说明.txt'),
  [
    '审查调查工作平台 · macOS 绿色版',
    '',
    '1. 解压整个文件夹，不要只拖 Petition.app；',
    '2. 双击 Petition.app 即可使用；',
    '3. 所有数据都在旁边的 data 文件夹里（petition.db、Attachments），',
    '   整个文件夹拷到 U 盘或另一台 Mac 就能继续用；',
    '4. 首次打开若被系统拦截，右键 Petition.app → 打开，或执行：',
    '   xattr -dr com.apple.quarantine Petition.app',
    '',
  ].join('\n'),
)

const zip = path.join(root, 'release', `${folderName}-portable.zip`)
fs.rmSync(zip, { force: true })
const res = spawnSync('ditto', ['-c', '-k', '--norsrc', '--noextattr', '--keepParent', stage, zip], { stdio: 'inherit' })
if (res.status !== 0) {
  console.error('[portable] ditto 压缩失败')
  process.exit(res.status ?? 1)
}
fs.rmSync(stageRoot, { recursive: true, force: true })
const bytes = fs.statSync(zip).size
console.log(`[portable] ${zip} (${(bytes / 1024 / 1024).toFixed(1)} MB)`)
