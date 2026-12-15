#!/usr/bin/env node
/**
 * 汇总单元测试、覆盖率、E2E、IPC/交互契约审计与版本升级测试，
 * 生成 test-results/summary.json、summary.md 与自包含 index.html。
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { spawnSync } from 'node:child_process'

const root = process.cwd()
const resultsDir = path.join(root, 'test-results')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

function exists(relative) {
  return fs.existsSync(path.join(resultsDir, relative))
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function percent(value) {
  const number = Number(value)
  return Number.isFinite(number) ? `${number.toFixed(2)}%` : '—'
}

function durationText(ms) {
  const value = Number(ms)
  if (!Number.isFinite(value)) return '—'
  if (value < 1000) return `${Math.round(value)}ms`
  if (value < 60_000) return `${(value / 1000).toFixed(1)}s`
  return `${Math.floor(value / 60_000)}m ${Math.round((value % 60_000) / 1000)}s`
}

function gitCommit() {
  if (process.env['GITHUB_SHA']) return process.env['GITHUB_SHA'].slice(0, 12)
  const res = spawnSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' })
  return res.status === 0 ? res.stdout.trim() : ''
}

function collectPlaywrightSpecs(suites, out = []) {
  for (const suite of suites ?? []) {
    for (const spec of suite.specs ?? []) {
      const tests = spec.tests ?? []
      const results = tests.flatMap((test) => test.results ?? [])
      const statuses = results.map((result) => result.status)
      const passed =
        tests.length > 0 &&
        tests.every((test) => test.status === 'expected' || test.status === 'flaky')
      const skipped = tests.length > 0 && tests.every((test) => test.status === 'skipped')
      const duration = results.reduce((sum, result) => sum + Number(result.duration ?? 0), 0)
      const error = results
        .flatMap((result) => result.errors ?? [])
        .map((item) => item.message ?? String(item))
        .find(Boolean)
      out.push({
        title: spec.title,
        file: spec.file,
        line: spec.line,
        ok: passed,
        skipped,
        status: skipped ? 'skipped' : passed ? 'passed' : 'failed',
        duration,
        statuses,
        error: error ? String(error).split('\n')[0] : '',
      })
    }
    collectPlaywrightSpecs(suite.suites, out)
  }
  return out
}

const unitRaw = readJson(path.join(resultsDir, 'unit-results.json'))
const coverageRaw = readJson(path.join(resultsDir, 'coverage', 'coverage-summary.json'))
const e2eRaw = readJson(path.join(resultsDir, 'e2e-results.json'))
const contractsRaw = readJson(path.join(resultsDir, 'contracts', 'contracts.json'))
const ipcHits = readJson(path.join(resultsDir, 'ipc-hits.json'))
const e2eHits = readJson(path.join(resultsDir, 'e2e-hits.json'))
const upgradeRaw = readJson(path.join(resultsDir, 'upgrade', 'upgrade-result.json'))
const portableRaw = readJson(path.join(resultsDir, 'portable', 'portable.json'))

const unit = unitRaw
  ? {
      ran: true,
      ok: Number(unitRaw.numFailedTests ?? 0) === 0 && Boolean(unitRaw.success),
      total: Number(unitRaw.numTotalTests ?? 0),
      passed: Number(unitRaw.numPassedTests ?? 0),
      failed: Number(unitRaw.numFailedTests ?? 0),
      suites: Number(unitRaw.numTotalTestSuites ?? 0),
      filesCount: (unitRaw.testResults ?? []).length,
      duration: (unitRaw.testResults ?? []).reduce(
        (sum, item) => sum + Math.max(0, Number(item.endTime ?? 0) - Number(item.startTime ?? 0)),
        0,
      ),
      files: (unitRaw.testResults ?? []).map((item) => ({
        name: path.basename(item.name ?? ''),
        ok: item.status === 'passed',
        duration: Number(item.endTime ?? 0) - Number(item.startTime ?? 0),
        tests: (item.assertionResults ?? []).length,
      })),
    }
  : { ran: false, ok: false, specs: [] }

const coverage = coverageRaw?.total
  ? {
      ran: true,
      ok: true,
      statements: coverageRaw.total.statements,
      branches: coverageRaw.total.branches,
      functions: coverageRaw.total.functions,
      lines: coverageRaw.total.lines,
    }
  : { ran: false, ok: false }

const e2eSpecs = e2eRaw ? collectPlaywrightSpecs(e2eRaw.suites) : []
const e2e = e2eRaw
  ? {
      ran: true,
      ok:
        e2eSpecs.length > 0 &&
        e2eSpecs.every((spec) => spec.ok || spec.skipped) &&
        Number(e2eRaw.stats?.unexpected ?? 0) === 0,
      total: e2eSpecs.length,
      passed: e2eSpecs.filter((spec) => spec.status === 'passed').length,
      failed: e2eSpecs.filter((spec) => spec.status === 'failed').length,
      skipped: e2eSpecs.filter((spec) => spec.status === 'skipped').length,
      flaky: Number(e2eRaw.stats?.flaky ?? 0),
      duration: Number(e2eRaw.stats?.duration ?? 0),
      specs: e2eSpecs,
    }
  : { ran: false, ok: false }

const contracts = contractsRaw
  ? {
      ran: true,
      ok: Boolean(contractsRaw.ok),
      strictRuntime: Boolean(contractsRaw.strictRuntime),
      summary: contractsRaw.summary ?? {},
      failures: contractsRaw.failures ?? [],
    }
  : { ran: false, ok: false }

const ipc = {
  ran: Boolean(ipcHits),
  ok: Boolean(ipcHits) && (ipcHits.missing ?? []).length === 0,
  registered: Number(ipcHits?.registered ?? 0),
  invoked: Number(ipcHits?.invoked ?? 0),
  missing: ipcHits?.missing ?? [],
}

const e2eClickHits = {
  ran: Boolean(e2eHits),
  count: Array.isArray(e2eHits?.clicks) ? e2eHits.clicks.length : 0,
  updatedAt: e2eHits?.updatedAt ?? null,
}

const upgrade = upgradeRaw
  ? {
      ran: true,
      ok: Boolean(upgradeRaw.ok),
      skipped: Boolean(upgradeRaw.skipped),
      currentVersion: upgradeRaw.currentVersion,
      fromTag: upgradeRaw.fromTag,
      platform: upgradeRaw.platform,
      arch: upgradeRaw.arch,
      reason: upgradeRaw.reason ?? '',
      checks: Array.isArray(upgradeRaw.checks) ? upgradeRaw.checks : [],
      failures: upgradeRaw.failures ?? [],
      oldApp: upgradeRaw.oldApp ?? '',
      newApp: upgradeRaw.newApp ?? '',
    }
  : { ran: false, ok: false, skipped: false, checks: [], failures: [] }

const portable = portableRaw
  ? {
      ran: true,
      ok: Boolean(portableRaw.ok),
      label: portableRaw.label ?? '',
      platform: portableRaw.platform ?? '',
      arch: portableRaw.arch ?? '',
      source: portableRaw.source ?? '',
      expectedDataDir: portableRaw.expectedDataDir ?? '',
      actualUserDataDir: portableRaw.actualUserDataDir ?? '',
      checks: Array.isArray(portableRaw.checks) ? portableRaw.checks : [],
      failures: portableRaw.failures ?? [],
    }
  : { ran: false, ok: true, checks: [], failures: [] }

const missingSections = []
if (!unit.ran) missingSections.push('单元测试')
if (!coverage.ran) missingSections.push('覆盖率')
if (!e2e.ran) missingSections.push('E2E')
if (!contracts.ran) missingSections.push('契约审计')
if (!ipc.ran) missingSections.push('IPC 命中')
if (!upgrade.ran) missingSections.push('升级测试')

const failedSections = []
if (unit.ran && !unit.ok) failedSections.push('单元测试')
if (e2e.ran && !e2e.ok) failedSections.push('E2E')
if (contracts.ran && !contracts.ok) failedSections.push('契约审计')
if (ipc.ran && !ipc.ok) failedSections.push('IPC 命中')
if (upgrade.ran && !upgrade.ok) failedSections.push('升级测试')
if (portable.ran && !portable.ok) failedSections.push('便携目录验证')

const commit = gitCommit()
const runUrl =
  process.env['GITHUB_SERVER_URL'] && process.env['GITHUB_REPOSITORY'] && process.env['GITHUB_RUN_ID']
    ? `${process.env['GITHUB_SERVER_URL']}/${process.env['GITHUB_REPOSITORY']}/actions/runs/${process.env['GITHUB_RUN_ID']}`
    : ''

const report = {
  generatedAt: new Date().toISOString(),
  version: pkg.version,
  commit,
  runUrl,
  platform: `${process.platform}-${process.arch}`,
  ok: missingSections.length === 0 && failedSections.length === 0,
  status:
    failedSections.length > 0 ? 'failed' : missingSections.length > 0 ? 'incomplete' : 'passed',
  missingSections,
  failedSections,
  unit,
  coverage,
  e2e,
  contracts,
  ipc,
  e2eClickHits,
  upgrade,
  portable,
}

fs.mkdirSync(resultsDir, { recursive: true })
fs.writeFileSync(
  path.join(resultsDir, 'summary.json'),
  `${JSON.stringify(report, null, 2)}\n`,
  'utf8',
)

const statusLabel = { passed: '全部通过', failed: '存在失败', incomplete: '结果不完整' }[report.status]
const md = []
md.push('# 自动化测试报告', '')
md.push(`- 版本：${report.version}`)
md.push(`- 提交：${commit || '—'}`)
md.push(`- 平台：${report.platform}`)
md.push(`- 生成时间：${report.generatedAt}`)
md.push(`- 总体结果：**${statusLabel}**`)
if (runUrl) md.push(`- CI 运行：${runUrl}`)
md.push('')
md.push('## 汇总', '', '| 模块 | 结果 | 关键指标 |', '| --- | --- | --- |')
md.push(
  `| 单元测试 | ${unit.ran ? (unit.ok ? '通过' : '失败') : '未运行'} | ${unit.ran ? `${unit.passed}/${unit.total}，${unit.filesCount} 个文件` : '—'} |`,
)
md.push(
  `| 覆盖率 | ${coverage.ran ? '已生成' : '未运行'} | ${coverage.ran ? `语句 ${percent(coverage.statements.pct)} / 分支 ${percent(coverage.branches.pct)} / 函数 ${percent(coverage.functions.pct)} / 行 ${percent(coverage.lines.pct)}` : '—'} |`,
)
md.push(
  `| E2E | ${e2e.ran ? (e2e.ok ? '通过' : '失败') : '未运行'} | ${e2e.ran ? `${e2e.passed}/${e2e.total}，${durationText(e2e.duration)}` : '—'} |`,
)
md.push(
  `| 交互契约 | ${contracts.ran ? (contracts.ok ? '通过' : '失败') : '未运行'} | ${contracts.ran ? `控件 ${contracts.summary.uniqueControlPatterns ?? 0} 个，实际点击 ${contracts.summary.runtimeClickedControls ?? 0} 个，未覆盖 ${contracts.summary.runtimeMissingControls ?? 0} 个` : '—'} |`,
)
md.push(
  `| IPC 接口 | ${ipc.ran ? (ipc.ok ? '通过' : '失败') : '未运行'} | ${ipc.ran ? `${ipc.invoked}/${ipc.registered} 个通道已调用` : '—'} |`,
)
md.push(
  `| 版本升级 | ${upgrade.ran ? (upgrade.skipped ? '跳过' : upgrade.ok ? '通过' : '失败') : '未运行'} | ${upgrade.ran ? `${upgrade.fromTag ?? '—'} → v${upgrade.currentVersion ?? report.version}，${upgrade.checks.length} 项检查` : '—'} |`,
)
if (portable.ran) {
  md.push(
    `| 便携目录 | ${portable.ok ? '通过' : '失败'} | ${portable.label}：userData = \`${portable.actualUserDataDir}\`，${portable.checks.length} 项检查 |`,
  )
}
md.push('')

if (missingSections.length) md.push(`> 未运行模块：${missingSections.join('、')}`, '')
if (failedSections.length) md.push(`> 失败模块：${failedSections.join('、')}`, '')

if (e2e.ran) {
  md.push('## E2E 用例', '', '| 用例 | 文件 | 结果 | 耗时 |', '| --- | --- | --- | --- |')
  for (const spec of e2e.specs) {
    md.push(
      `| ${spec.title} | ${spec.file}:${spec.line} | ${spec.status === 'passed' ? '通过' : spec.status === 'skipped' ? '跳过' : '失败'} | ${durationText(spec.duration)} |`,
    )
  }
  md.push('')
}

if (upgrade.ran && upgrade.checks.length) {
  md.push('## 升级检查', '', '| 检查项 | 结果 | 说明 |', '| --- | --- | --- |')
  for (const item of upgrade.checks) {
    md.push(
      `| ${item.name} | ${item.ok ? '通过' : '失败'} | ${String(item.detail).replace(/\|/g, '\\|')} |`,
    )
  }
  md.push('')
}

if (portable.ran && portable.checks.length) {
  md.push('## 绿色包便携目录检查', '', '| 检查项 | 结果 | 说明 |', '| --- | --- | --- |')
  for (const item of portable.checks) {
    md.push(
      `| ${item.name} | ${item.ok ? '通过' : '失败'} | ${String(item.detail).replace(/\|/g, '\\|')} |`,
    )
  }
  md.push('')
}

md.push('## 产物', '')
const artifacts = [
  ['HTML 报告', 'index.html'],
  ['覆盖率报告', 'coverage/index.html'],
  ['Playwright 报告', 'e2e-html/index.html'],
  ['契约审计', 'contracts/contracts.md'],
  ['升级测试报告', 'upgrade/upgrade.md'],
  ['便携目录验证', 'portable/portable.md'],
  ['JUnit（单元）', 'unit-junit.xml'],
  ['JUnit（E2E）', 'e2e-junit.xml'],
]
for (const [label, relative] of artifacts) {
  if (exists(relative)) md.push(`- ${label}：\`test-results/${relative}\``)
}
md.push('')
fs.writeFileSync(path.join(resultsDir, 'summary.md'), md.join('\n'), 'utf8')

const badge = (ok, label) =>
  `<span class="badge ${ok ? 'ok' : 'fail'}">${escapeHtml(label)}</span>`

const rows = []
rows.push(
  `<tr><td>单元测试</td><td>${unit.ran ? badge(unit.ok, unit.ok ? '通过' : '失败') : badge(false, '未运行')}</td><td>${unit.ran ? `${unit.passed}/${unit.total}（${unit.filesCount} 个文件）` : '—'}</td></tr>`,
)
rows.push(
  `<tr><td>覆盖率</td><td>${coverage.ran ? badge(true, '已生成') : badge(false, '未运行')}</td><td>${coverage.ran ? `语句 ${percent(coverage.statements.pct)} · 分支 ${percent(coverage.branches.pct)} · 函数 ${percent(coverage.functions.pct)} · 行 ${percent(coverage.lines.pct)}` : '—'}</td></tr>`,
)
rows.push(
  `<tr><td>E2E</td><td>${e2e.ran ? badge(e2e.ok, e2e.ok ? '通过' : '失败') : badge(false, '未运行')}</td><td>${e2e.ran ? `${e2e.passed}/${e2e.total}，${durationText(e2e.duration)}` : '—'}</td></tr>`,
)
rows.push(
  `<tr><td>交互契约</td><td>${contracts.ran ? badge(contracts.ok, contracts.ok ? '通过' : '失败') : badge(false, '未运行')}</td><td>${contracts.ran ? `控件 ${contracts.summary.uniqueControlPatterns ?? 0}，点击 ${contracts.summary.runtimeClickedControls ?? 0}，未覆盖 ${contracts.summary.runtimeMissingControls ?? 0}` : '—'}</td></tr>`,
)
rows.push(
  `<tr><td>IPC 接口</td><td>${ipc.ran ? badge(ipc.ok, ipc.ok ? '通过' : '失败') : badge(false, '未运行')}</td><td>${ipc.ran ? `${ipc.invoked}/${ipc.registered} 通道已调用` : '—'}</td></tr>`,
)
rows.push(
  `<tr><td>版本升级</td><td>${upgrade.ran ? badge(upgrade.ok || upgrade.skipped, upgrade.skipped ? '跳过' : upgrade.ok ? '通过' : '失败') : badge(false, '未运行')}</td><td>${upgrade.ran ? `${escapeHtml(upgrade.fromTag ?? '—')} → v${escapeHtml(upgrade.currentVersion ?? report.version)}，${upgrade.checks.length} 项检查` : '—'}</td></tr>`,
)
if (portable.ran) {
  rows.push(
    `<tr><td>便携目录</td><td>${badge(portable.ok, portable.ok ? '通过' : '失败')}</td><td>${escapeHtml(portable.label)}：userData = <code>${escapeHtml(portable.actualUserDataDir)}</code>，${portable.checks.length} 项检查</td></tr>`,
  )
}

const e2eRows = (e2e.specs ?? [])
  .map(
    (spec) =>
      `<tr><td>${escapeHtml(spec.title)}</td><td><code>${escapeHtml(spec.file)}:${spec.line}</code></td><td>${badge(spec.status === 'passed', spec.status === 'passed' ? '通过' : spec.status === 'skipped' ? '跳过' : '失败')}</td><td>${durationText(spec.duration)}</td></tr>`,
  )
  .join('\n')

const upgradeRows = (upgrade.checks ?? [])
  .map(
    (item) =>
      `<tr><td>${escapeHtml(item.name)}</td><td>${badge(Boolean(item.ok), item.ok ? '通过' : '失败')}</td><td>${escapeHtml(item.detail)}</td></tr>`,
  )
  .join('\n')

const portableRows = (portable.checks ?? [])
  .map(
    (item) =>
      `<tr><td>${escapeHtml(item.name)}</td><td>${badge(Boolean(item.ok), item.ok ? '通过' : '失败')}</td><td>${escapeHtml(item.detail)}</td></tr>`,
  )
  .join('\n')

const links = artifacts
  .filter(([, relative]) => exists(relative))
  .map(([label, relative]) => `<a href="${escapeHtml(relative)}">${escapeHtml(label)}</a>`)
  .join('')

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>自动化测试报告 · v${escapeHtml(report.version)}</title>
<style>
:root { --bg:#f5f7fa; --card:#fff; --text:#1f2937; --muted:#64748b; --line:#e5e7eb; --ok:#15803d; --ok-bg:#dcfce7; --fail:#b91c1c; --fail-bg:#fee2e2; --accent:#0f4c81; }
* { box-sizing: border-box; }
body { margin:0; padding:28px; font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif; color:var(--text); background:var(--bg); }
main { max-width:1080px; margin:0 auto; }
h1 { margin:0 0 4px; font-size:24px; }
h2 { margin:28px 0 12px; font-size:17px; }
.meta { color:var(--muted); font-size:13px; margin-bottom:18px; }
.meta code { background:#eef2f7; padding:1px 6px; border-radius:4px; }
.status { display:inline-block; padding:2px 10px; border-radius:999px; font-weight:600; margin-right:8px; }
.status.passed { color:var(--ok); background:var(--ok-bg); }
.status.failed { color:var(--fail); background:var(--fail-bg); }
.status.incomplete { color:#92400e; background:#fef3c7; }
.card { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:16px 18px; margin-bottom:16px; }
table { width:100%; border-collapse:collapse; background:var(--card); }
th,td { padding:9px 10px; border-bottom:1px solid var(--line); text-align:left; vertical-align:top; }
th { font-size:12px; color:var(--muted); font-weight:600; background:#f8fafc; }
tr:last-child td { border-bottom:none; }
.badge { display:inline-block; padding:1px 8px; border-radius:999px; font-size:12px; font-weight:600; }
.badge.ok { color:var(--ok); background:var(--ok-bg); }
.badge.fail { color:var(--fail); background:var(--fail-bg); }
code { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:12px; }
.links a { display:inline-block; margin:0 12px 6px 0; color:var(--accent); text-decoration:none; }
.links a:hover { text-decoration:underline; }
</style>
</head>
<body>
<main>
  <h1>自动化测试报告</h1>
  <div class="meta">
    <span class="status ${report.status}">${escapeHtml(statusLabel)}</span>
    版本 v${escapeHtml(report.version)} · 提交 <code>${escapeHtml(commit || '—')}</code> · ${escapeHtml(report.platform)} · ${escapeHtml(report.generatedAt)}
    ${runUrl ? ` · <a href="${escapeHtml(runUrl)}">CI 运行</a>` : ''}
  </div>
  <div class="card">
    <table>
      <thead><tr><th>模块</th><th>结果</th><th>关键指标</th></tr></thead>
      <tbody>${rows.join('\n')}</tbody>
    </table>
  </div>
  ${
    e2e.ran
      ? `<h2>E2E 用例</h2><div class="card"><table><thead><tr><th>用例</th><th>文件</th><th>结果</th><th>耗时</th></tr></thead><tbody>${e2eRows}</tbody></table></div>`
      : ''
  }
  ${
    upgrade.ran && upgrade.checks.length
      ? `<h2>版本升级检查</h2><div class="card"><table><thead><tr><th>检查项</th><th>结果</th><th>说明</th></tr></thead><tbody>${upgradeRows}</tbody></table></div>`
      : ''
  }
  ${
    portable.ran && portable.checks.length
      ? `<h2>绿色包便携目录检查</h2><div class="card"><table><thead><tr><th>检查项</th><th>结果</th><th>说明</th></tr></thead><tbody>${portableRows}</tbody></table></div>`
      : ''
  }
  <h2>产物</h2>
  <div class="card links">${links || '<span class="meta">暂无可用产物</span>'}</div>
</main>
</body>
</html>
`
fs.writeFileSync(path.join(resultsDir, 'index.html'), html, 'utf8')

console.log(`[report] 总体结果：${statusLabel}`)
console.log(`[report] Markdown：test-results/summary.md`)
console.log(`[report] HTML：test-results/index.html`)
if (process.argv.includes('--strict') && !report.ok) process.exitCode = 1
