#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { parse } from '@vue/compiler-sfc'

const root = process.cwd()
const requireRuntime = process.argv.includes('--runtime')
const outputDir = path.join(root, 'test-results', 'contracts')

function walkFiles(dir, predicate) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkFiles(full, predicate))
    else if (predicate(full)) out.push(full)
  }
  return out
}

function attrValue(node, name) {
  return node.props.find(
    (prop) => prop.type === 6 && prop.name === name && prop.value?.content !== undefined,
  )?.value?.content
}

function directive(node, name) {
  return node.props.find(
    (prop) =>
      prop.type === 7 &&
      ((prop.name === 'on' && prop.arg?.content === name) ||
        (prop.name === 'bind' && prop.arg?.content === name)),
  )
}

const INTERACTIVE_TAGS = new Set([
  'button',
  'input',
  'select',
  'textarea',
  'a',
  'el-button',
  'el-switch',
  'el-checkbox',
  'el-upload',
])

function isInteractive(node) {
  if (node.type !== 1) return false
  const tag = String(node.tag ?? '').toLowerCase()
  if (INTERACTIVE_TAGS.has(tag)) return true
  if (directive(node, 'click')) return true
  if (attrValue(node, 'role') === 'button') return true
  if (attrValue(node, 'tabindex') !== undefined) return true
  return false
}

function normalizeTestId(expression) {
  const raw = String(expression ?? '').trim()
  if (!raw) return ''
  const literal = raw.match(/^(['"])(.*)\1$/)
  if (literal) return literal[2]
  if (raw.startsWith('`')) {
    return raw
      .slice(1, -1)
      .replace(/\$\{[^}]+\}/g, '*')
      .replace(/\*+/g, '*')
  }
  const prefix = raw.match(/^['"]([^'"]*)['"]\s*\+/)
  if (prefix) return `${prefix[1]}*`
  return `<dynamic:${raw}>`
}

function testIdOf(node) {
  const staticId = attrValue(node, 'data-testid')
  if (staticId !== undefined) return normalizeTestId(JSON.stringify(staticId))
  const bound = directive(node, 'data-testid')
  if (bound?.exp?.content) return normalizeTestId(bound.exp.content)
  return ''
}

function walkAst(node, visit) {
  if (!node || typeof node !== 'object') return
  visit(node)
  if (Array.isArray(node.children)) {
    for (const child of node.children) walkAst(child, visit)
  }
  if (Array.isArray(node.branches)) {
    for (const branch of node.branches) walkAst(branch, visit)
  }
}

const controls = []
const missingTestIds = []
const vueFiles = walkFiles(path.join(root, 'src', 'renderer', 'src'), (file) =>
  file.endsWith('.vue'),
)

for (const file of vueFiles.sort()) {
  const source = fs.readFileSync(file, 'utf8')
  const { descriptor } = parse(source, { filename: file })
  if (!descriptor.template?.ast) continue
  walkAst(descriptor.template.ast, (node) => {
    if (!isInteractive(node)) return
    const testId = testIdOf(node)
    const relative = path.relative(root, file).split(path.sep).join('/')
    const line = node.loc?.start?.line ?? 1
    if (!testId) {
      missingTestIds.push({ file: relative, line, tag: node.tag })
      return
    }
    controls.push({ pattern: testId, file: relative, line, tag: node.tag })
  })
}

const printSource = fs.readFileSync(path.join(root, 'src', 'main', 'print.ts'), 'utf8')
for (const match of printSource.matchAll(/data-testid="([^"]+)"/g)) {
  controls.push({
    pattern: match[1],
    file: 'src/main/print.ts',
    line: printSource.slice(0, match.index).split('\n').length,
    tag: 'button',
  })
}

const uniquePatterns = [...new Set(controls.map((control) => control.pattern))].sort()
const mappingFile = path.join(root, 'tests', 'contracts', 'controls.json')
let mapping = { rules: [] }
try {
  mapping = JSON.parse(fs.readFileSync(mappingFile, 'utf8'))
} catch {
  // 缺失映射会在结果中明确报告，不会伪造通过。
}

function matches(pattern, value) {
  if (pattern.endsWith('*')) return value.startsWith(pattern.slice(0, -1))
  return pattern === value
}

function mappedTests(pattern) {
  const rule = (mapping.rules ?? []).find((item) => matches(String(item.match), pattern))
  if (!rule) return []
  return (rule.tests ?? []).filter((testFile) => fs.existsSync(path.join(root, testFile)))
}

const unmappedControls = uniquePatterns
  .map((pattern) => ({ pattern, tests: mappedTests(pattern) }))
  .filter((item) => item.tests.length === 0)

const preloadSource = fs.readFileSync(path.join(root, 'src', 'preload', 'index.ts'), 'utf8')
const preloadChannels = [
  ...new Set([...preloadSource.matchAll(/invoke\(\s*'([^']+)'/g)].map((match) => match[1])),
].sort()
const ipcSource = fs.readFileSync(path.join(root, 'src', 'main', 'ipc.ts'), 'utf8')
const registeredChannels = [
  ...new Set([...ipcSource.matchAll(/ipcMain\.handle\(\s*'([^']+)'/g)].map((match) => match[1])),
].sort()
const unregisteredPreloadChannels = preloadChannels.filter(
  (channel) => !registeredChannels.includes(channel),
)

let runtimeClicks = []
try {
  const hits = JSON.parse(fs.readFileSync(path.join(root, 'test-results', 'e2e-hits.json'), 'utf8'))
  runtimeClicks = Array.isArray(hits.clicks) ? hits.clicks : []
} catch {
  runtimeClicks = []
}

const runtimeMissingControls = uniquePatterns.filter(
  (pattern) => !runtimeClicks.some((click) => matches(pattern, String(click))),
)

let ipcHits = { channels: [], missing: registeredChannels }
try {
  ipcHits = JSON.parse(fs.readFileSync(path.join(root, 'test-results', 'ipc-hits.json'), 'utf8'))
} catch {
  // 未运行 IPC 测试时保持缺失状态。
}

const failures = []
if (missingTestIds.length) failures.push(`${missingTestIds.length} 个交互节点缺少 data-testid`)
if (unmappedControls.length) failures.push(`${unmappedControls.length} 个交互契约没有有效测试映射`)
if (unregisteredPreloadChannels.length) {
  failures.push(`${unregisteredPreloadChannels.length} 个 preload 通道没有主进程 handler`)
}
if (requireRuntime && runtimeMissingControls.length) {
  failures.push(`${runtimeMissingControls.length} 个交互控件没有被 E2E 实际点击`)
}
if (requireRuntime && ipcHits.missing?.length) {
  failures.push(`${ipcHits.missing.length} 个 IPC 通道没有被测试调用`)
}

const result = {
  generatedAt: new Date().toISOString(),
  strictRuntime: requireRuntime,
  ok: failures.length === 0,
  failures,
  summary: {
    vueFiles: vueFiles.length,
    interactiveNodes: controls.length,
    uniqueControlPatterns: uniquePatterns.length,
    missingTestIds: missingTestIds.length,
    unmappedControls: unmappedControls.length,
    runtimeClickedControls: runtimeClicks.length,
    runtimeMissingControls: runtimeMissingControls.length,
    preloadChannels: preloadChannels.length,
    registeredIpcChannels: registeredChannels.length,
    ipcChannelsHit: Array.isArray(ipcHits.channels) ? ipcHits.channels.length : 0,
    ipcChannelsMissing: ipcHits.missing?.length ?? registeredChannels.length,
  },
  missingTestIds,
  unmappedControls,
  unregisteredPreloadChannels,
  runtimeMissingControls,
  ipcMissing: ipcHits.missing ?? registeredChannels,
  controls,
}

fs.mkdirSync(outputDir, { recursive: true })
fs.writeFileSync(
  path.join(outputDir, 'contracts.json'),
  `${JSON.stringify(result, null, 2)}\n`,
  'utf8',
)
const markdown = [
  '# 交互与接口契约审计',
  '',
  `- 结果：${result.ok ? '通过' : '未通过'}`,
  `- Vue 文件：${result.summary.vueFiles}`,
  `- 交互节点：${result.summary.interactiveNodes}（去重模式 ${result.summary.uniqueControlPatterns}）`,
  `- 缺少 testid：${result.summary.missingTestIds}`,
  `- 未映射测试：${result.summary.unmappedControls}`,
  `- E2E 实际点击：${result.summary.runtimeClickedControls}（未覆盖模式 ${result.summary.runtimeMissingControls}）`,
  `- Preload 通道：${result.summary.preloadChannels}`,
  `- IPC handler：${result.summary.registeredIpcChannels}`,
  `- IPC 已调用：${result.summary.ipcChannelsHit}（未调用 ${result.summary.ipcChannelsMissing}）`,
  '',
  ...(failures.length ? ['## 失败项', '', ...failures.map((item) => `- ${item}`)] : []),
  '',
].join('\n')
fs.writeFileSync(path.join(outputDir, 'contracts.md'), markdown, 'utf8')

console.log(markdown)
if (!result.ok) process.exitCode = 1
