import {
  _electron as electron,
  test as base,
  expect,
  type ElectronApplication,
  type Page,
  type TestInfo,
} from '@playwright/test'
import Database from 'better-sqlite3'
import { createHash, randomBytes, scryptSync } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const TEST_ADMIN_PASSWORD = ['E2e', 'Admin', 'Secret', '2026'].join('')
export const TEST_USER_PASSWORD = ['E2e', 'User', 'Secret', '2026'].join('')

export interface E2eFixtures {
  app: ElectronApplication
  page: Page
  dataDir: string
  ioFile: string
}

export interface E2eIoState {
  openDialog: Array<{ canceled: boolean; filePaths: string[] }>
  messageBox: Array<number | { response: number; checkboxChecked?: boolean }>
  openPath: string[]
  events: Array<Record<string, unknown>>
}

function hashPassword(plain: string): string {
  const salt = randomBytes(16)
  const hash = scryptSync(plain, salt, 64)
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}

function safeName(value: string): string {
  const ascii = value
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  const hash = createHash('sha1').update(value).digest('hex').slice(0, 8)
  return ascii ? `${ascii}-${hash}` : hash
}

function prepareDataDir(testInfo: TestInfo): string {
  const root = process.cwd()
  const runId = `${safeName(testInfo.titlePath.join(' / '))}-${testInfo.repeatEachIndex}-${testInfo.workerIndex}-${testInfo.parallelIndex}`
  const dataDir = path.join(root, 'test-results', 'e2e-data', runId)
  fs.rmSync(dataDir, { recursive: true, force: true })
  fs.mkdirSync(dataDir, { recursive: true })
  const seed = path.join(root, 'resources', 'seed', 'petition.db')
  const target = path.join(dataDir, 'petition.db')
  fs.copyFileSync(seed, target)
  const db = new Database(target)
  try {
    db.prepare('UPDATE Users SET Password = ? WHERE Username = ?').run(
      hashPassword(TEST_ADMIN_PASSWORD),
      'admin',
    )
  } finally {
    db.close()
  }
  return dataDir
}

function emptyIo(): E2eIoState {
  return { openDialog: [], messageBox: [], openPath: [], events: [] }
}

function installClickRecorder(): void {
  const scope = window as typeof window & {
    __petitionClickInstalled?: boolean
    __petitionClickHits?: string[]
    __petitionRecordClick?: (value: string) => void
  }
  if (scope.__petitionClickInstalled) return
  scope.__petitionClickInstalled = true
  const storageKey = '__petition_e2e_click_hits__'
  let stored: string[] = []
  try {
    const parsed = JSON.parse(sessionStorage.getItem(storageKey) ?? '[]')
    if (Array.isArray(parsed)) stored = parsed.map(String)
  } catch {
    stored = []
  }
  scope.__petitionClickHits = stored
  const record = (event: Event): void => {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : []
    for (const item of path) {
      if (!(item instanceof Element)) continue
      const id = item.getAttribute('data-testid')
      if (!id) continue
      if (!scope.__petitionClickHits?.includes(id)) {
        scope.__petitionClickHits?.push(id)
        try {
          sessionStorage.setItem(storageKey, JSON.stringify(scope.__petitionClickHits))
        } catch {
          /* sessionStorage 不可用时仍保留当前文档内的记录 */
        }
      }
      scope.__petitionRecordClick?.(id)
      break
    }
  }
  document.addEventListener('click', record, true)
  document.addEventListener('change', record, true)
  document.addEventListener('focusin', record, true)
}

export async function mergeClickHits(values: Iterable<string>): Promise<void> {
  const file = path.join(process.cwd(), 'test-results', 'e2e-hits.json')
  let current: { clicks: string[]; updatedAt?: string } = { clicks: [] }
  try {
    current = JSON.parse(fs.readFileSync(file, 'utf8')) as { clicks: string[] }
  } catch {
    current = { clicks: [] }
  }
  const clicks = new Set([...(current.clicks ?? []), ...values])
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(
    file,
    `${JSON.stringify({ updatedAt: new Date().toISOString(), clicks: [...clicks].sort() }, null, 2)}\n`,
    'utf8',
  )
}

export const test = base.extend<E2eFixtures>({
  dataDir: async ({}, use, testInfo) => {
    await use(prepareDataDir(testInfo))
  },
  ioFile: async ({ dataDir }, use) => {
    const file = path.join(dataDir, 'e2e-io.json')
    fs.writeFileSync(file, `${JSON.stringify(emptyIo(), null, 2)}\n`, 'utf8')
    await use(file)
  },
  app: async ({ dataDir, ioFile }, use) => {
    const env = { ...process.env } as Record<string, string>
    delete env['ELECTRON_RUN_AS_NODE']
    env['MALL_USER_DATA'] = dataDir
    env['PETITION_E2E'] = '1'
    env['PETITION_E2E_IO'] = ioFile
    env['ELECTRON_DISABLE_SECURITY_WARNINGS'] = 'true'
    const app = await electron.launch({
      args: [path.join(process.cwd(), 'out', 'main', 'index.js')],
      env,
    })
    await use(app)
    const closePromise = app.close().catch(() => undefined)
    const closed = await Promise.race([
      closePromise.then(() => true),
      new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), 8_000)
        timer.unref?.()
      }),
    ])
    if (!closed) {
      try {
        app.process().kill('SIGKILL')
      } catch {
        /* ignore */
      }
      await Promise.race([
        closePromise,
        new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 3_000)
          timer.unref?.()
        }),
      ])
    }
  },
  page: async ({ app }, use) => {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await page.addInitScript(installClickRecorder)
    await page.evaluate(installClickRecorder)
    await use(page)
    const clicks = await page
      .evaluate(
        () =>
          (window as typeof window & { __petitionClickHits?: string[] }).__petitionClickHits ?? [],
      )
      .catch(() => [])
    await mergeClickHits(clicks)
  },
})

export { expect }

export async function installRecorder(page: Page): Promise<void> {
  await page.evaluate(installClickRecorder)
}

export function readIo(ioFile: string): E2eIoState {
  return JSON.parse(fs.readFileSync(ioFile, 'utf8')) as E2eIoState
}

export function updateIo(ioFile: string, mutator: (state: E2eIoState) => void): void {
  const state = readIo(ioFile)
  mutator(state)
  fs.writeFileSync(ioFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
}

export function queueOpenDialog(
  ioFile: string,
  ...results: Array<{ canceled: boolean; filePaths: string[] }>
): void {
  updateIo(ioFile, (state) => state.openDialog.push(...results))
}

export function queueMessageBox(
  ioFile: string,
  ...results: Array<number | { response: number; checkboxChecked?: boolean }>
): void {
  updateIo(ioFile, (state) => state.messageBox.push(...results))
}

export function queueOpenPath(ioFile: string, ...results: string[]): void {
  updateIo(ioFile, (state) => state.openPath.push(...results))
}

export async function callApi(page: Page, method: string, ...args: unknown[]): Promise<any> {
  return page.evaluate(
    async ({ method, args }) => {
      const parts = method.split('.')
      let owner: any = (window as any).api
      for (const part of parts.slice(0, -1)) owner = owner[part]
      return owner[parts[parts.length - 1]](...args)
    },
    { method, args },
  )
}

export function field(page: Page, testId: string) {
  return page
    .locator(
      `[data-testid="${testId}"]:is(input, textarea, select), [data-testid="${testId}"] :is(input, textarea, select)`,
    )
    .first()
}

export async function fillField(page: Page, testId: string, value: string): Promise<void> {
  await field(page, testId).fill(value)
}

export async function clickField(page: Page, testId: string): Promise<void> {
  await field(page, testId).click()
}

export async function login(
  page: Page,
  username = 'admin',
  password = TEST_ADMIN_PASSWORD,
): Promise<void> {
  const usernameInput = field(page, 'login-username')
  const passwordInput = field(page, 'login-password')
  await usernameInput.fill('')
  await usernameInput.pressSequentially(username)
  await passwordInput.fill('')
  await passwordInput.pressSequentially(password)
  await expect(usernameInput).toHaveValue(username)
  await expect(passwordInput).toHaveValue(password)
  await passwordInput.blur()
  await page.getByTestId('login-submit').click()
  await expect(page.getByTestId('nav-home')).toBeVisible()
}

export async function loginAdmin(page: Page): Promise<void> {
  await login(page)
}

export async function chooseSelectOption(
  page: Page,
  testId: string,
  label: string | RegExp,
): Promise<void> {
  await page.getByTestId(testId).click()
  const dropdown = await selectDropdown(page, testId)
  await dropdown
    .locator('.el-select-dropdown__item')
    .filter({ hasText: label })
    .first()
    .click()
}

async function selectDropdown(page: Page, testId: string) {
  const root = page.getByTestId(testId).first()
  const role = await root.getAttribute('role')
  let combobox = root
  if (role !== 'combobox') {
    const nested = root.locator('[role="combobox"]').first()
    if ((await nested.count()) > 0) combobox = nested
  }
  const controlled =
    (await combobox.getAttribute('aria-controls')) ??
    (await combobox.getAttribute('aria-owns'))
  if (controlled) return page.locator(`#${controlled}`)
  return page.locator('.el-select-dropdown:visible').last()
}

export async function chooseFirstSelectOption(page: Page, testId: string): Promise<void> {
  const dropdown = await selectDropdown(page, testId)
  await dropdown.locator('.el-select-dropdown__item').first().click()
}

export async function fillDatePicker(page: Page, testId: string, value: string): Promise<void> {
  const input = field(page, testId)
  await input.click()
  await input.fill(value)
  await input.press('Enter')
}

export async function confirmMessageBox(page: Page): Promise<void> {
  await page
    .locator('.el-message-box:visible .el-message-box__btns .el-button--primary')
    .click()
}

export async function seedComplaint(
  page: Page,
  code: string,
  overrides: Record<string, unknown> = {},
): Promise<void> {
  const data = {
    OriginalCode: code,
    Category: '信访件',
    ReceiveTime: '2026-03-10 09:30:00',
    TargetType: '个人',
    TargetName: '测试对象',
    ProblemSummary: '自动化测试问题摘要',
    ReportForm: '实名',
    IsCompleted: '否',
    IsOverdue: '否',
    ClueSource: '基层报送',
    DisposeMethod: '谈话函询',
    DisposeForm: '第一种形态',
    DisposeResult: '给予谈话提醒后了结',
    MainHandler: '王主办',
    ...overrides,
  }
  const result = await callApi(page, 'complaints.save', { isNew: true, data })
  if (!result?.ok) throw new Error(`创建测试记录失败：${result?.error ?? 'unknown'}`)
}

export function outputDirectory(dataDir: string, name: string): string {
  const dir = path.join(dataDir, 'test-output', name)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}
