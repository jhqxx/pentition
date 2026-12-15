import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { BrowserWindow } from 'electron'
import { buildImportTemplate } from '../../src/main/excel'
import { logoutCurrentUser, registerIpc } from '../../src/main/ipc'
import { __electronMock } from '../stubs/electron'
import {
  TEST_ADMIN_PASSWORD,
  TEST_USER_PASSWORD,
  makeComplaint,
  setupRuntime,
  type UnitRuntime,
} from './helpers/runtime'

interface IoState {
  openDialog: Array<{ canceled: boolean; filePaths: string[] }>
  messageBox: Array<number | { response: number; checkboxChecked?: boolean }>
  openPath: string[]
  events: Array<Record<string, unknown>>
}

const invokedChannels = new Set<string>()
let runtime: UnitRuntime
let window: BrowserWindow
let ioFile: string

function readIo(): IoState {
  return JSON.parse(fs.readFileSync(ioFile, 'utf8')) as IoState
}

function updateIo(mutator: (state: IoState) => void): void {
  const state = readIo()
  mutator(state)
  fs.writeFileSync(ioFile, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
}

function queueOpenDialog(...results: Array<{ canceled: boolean; filePaths: string[] }>): void {
  updateIo((state) => state.openDialog.push(...results))
}

async function ipc(channel: string, ...args: unknown[]): Promise<any> {
  invokedChannels.add(channel)
  return __electronMock.invoke(channel, ...args)
}

async function loginAdmin(): Promise<void> {
  const result = await ipc('auth:login', {
    username: 'admin',
    password: TEST_ADMIN_PASSWORD,
  })
  expect(result).toMatchObject({ ok: true, data: { role: 'Admin' } })
}

beforeAll(() => {
  fs.mkdirSync('test-results', { recursive: true })
})

beforeEach(() => {
  logoutCurrentUser()
  runtime = setupRuntime()
  process.env['PETITION_E2E'] = '1'
  ioFile = path.join(runtime.root, 'e2e-io.json')
  process.env['PETITION_E2E_IO'] = ioFile
  fs.writeFileSync(
    ioFile,
    JSON.stringify({ openDialog: [], messageBox: [], openPath: [], events: [] }),
    'utf8',
  )
  window = new BrowserWindow()
  registerIpc(() => window)
})

afterEach(() => {
  logoutCurrentUser()
  delete process.env['PETITION_E2E']
  delete process.env['PETITION_E2E_IO']
  runtime.cleanup()
})

afterAll(() => {
  const source = fs.readFileSync('src/main/ipc.ts', 'utf8')
  const registered = [...source.matchAll(/ipcMain\.handle\(\s*'([^']+)'/g)].map((match) => match[1])
  const missing = registered.filter((channel) => !invokedChannels.has(channel))
  const hits = {
    generatedAt: new Date().toISOString(),
    registered: registered.length,
    invoked: invokedChannels.size,
    missing,
    channels: [...invokedChannels].sort(),
  }
  fs.writeFileSync('test-results/ipc-hits.json', `${JSON.stringify(hits, null, 2)}\n`, 'utf8')
  expect(missing).toEqual([])
})

describe('IPC contracts', () => {
  it('covers window, authentication, profile, settings and app metadata', async () => {
    expect(await ipc('win:minimize')).toEqual({ ok: true, data: true })
    expect(await ipc('win:toggle-maximize')).toEqual({ ok: true, data: true })
    expect(await ipc('win:toggle-maximize')).toEqual({ ok: true, data: false })
    expect(await ipc('win:close')).toEqual({ ok: true, data: true })

    expect(await ipc('auth:remember:get')).toEqual({
      ok: true,
      data: { accounts: [], lastUsername: '' },
    })
    expect(
      await ipc('auth:remember:save', {
        remember: true,
        username: 'admin',
        password: TEST_ADMIN_PASSWORD,
      }),
    ).toEqual({ ok: true, data: { saved: true, encrypted: true } })
    expect(await ipc('auth:remember:get')).toMatchObject({
      ok: true,
      data: {
        accounts: [{ username: 'admin', password: TEST_ADMIN_PASSWORD }],
        lastUsername: 'admin',
      },
    })
    expect(await ipc('auth:remember:clear')).toEqual({ ok: true, data: true })
    expect(await ipc('auth:remember:get')).toEqual({
      ok: true,
      data: { accounts: [], lastUsername: 'admin' },
    })

    expect(
      await ipc('auth:login', { username: 'admin', password: 'wrong-password' }),
    ).toMatchObject({ ok: false })
    await loginAdmin()
    expect(await ipc('auth:current')).toMatchObject({
      ok: true,
      data: { username: 'admin', role: 'Admin' },
    })

    expect(await ipc('profile:get')).toMatchObject({
      ok: true,
      data: { Username: 'admin' },
    })
    expect(
      await ipc('profile:save', {
        realName: '测试管理员',
        department: '测试部门',
        email: 'admin@example.test',
        phone: '13800000000',
      }),
    ).toMatchObject({ ok: true, data: { realName: '测试管理员' } })
    expect(
      await ipc('profile:password', {
        oldPassword: TEST_ADMIN_PASSWORD,
        newPassword: TEST_ADMIN_PASSWORD,
      }),
    ).toEqual({ ok: true, data: true })

    const pickedDirs = ['db-pick', 'attachments-pick', 'import-pick', 'export-pick'].map((name) =>
      path.join(runtime.root, name),
    )
    pickedDirs.forEach((dir) => fs.mkdirSync(dir, { recursive: true }))
    queueOpenDialog(...pickedDirs.map((dir) => ({ canceled: false, filePaths: [dir] })))
    expect(await ipc('settings:pick', 'db')).toEqual({
      ok: true,
      data: path.join(pickedDirs[0], 'petition.db'),
    })
    expect(await ipc('settings:pick', 'attachments')).toEqual({
      ok: true,
      data: pickedDirs[1],
    })
    expect(await ipc('settings:pick', 'import')).toEqual({
      ok: true,
      data: pickedDirs[2],
    })
    expect(await ipc('settings:pick', 'export')).toEqual({
      ok: true,
      data: pickedDirs[3],
    })

    const settings = await ipc('settings:get')
    expect(settings.ok).toBe(true)
    expect(await ipc('settings:save', settings.data)).toMatchObject({ ok: true })
    for (const target of ['db', 'attachments', 'downloads', 'import', 'export']) {
      expect(await ipc('app:reveal', target)).toEqual({ ok: true, data: true })
    }
    expect(await ipc('app:meta')).toMatchObject({
      ok: true,
      version: '0.4.2',
      platform: process.platform,
    })

    expect(await ipc('auth:logout')).toEqual({ ok: true, data: true })
    expect(await ipc('auth:current')).toEqual({ ok: true, data: null })
    await loginAdmin()
  })

  it('covers complaint workflows and dictionary CRUD', async () => {
    await loginAdmin()
    const letter = makeComplaint('XF-IPC')
    expect(await ipc('complaint:save', { isNew: true, data: letter })).toEqual({
      ok: true,
      data: 'XF-IPC',
    })
    expect(
      await ipc('complaint:save', {
        isNew: true,
        data: makeComplaint('XS-IPC', {
          Category: '问题线索',
          DisposeForm: '第一种形态',
          DisposeMethod: '谈话函询',
        }),
      }),
    ).toEqual({ ok: true, data: 'XS-IPC' })
    expect(
      await ipc('complaint:save', {
        isNew: true,
        data: makeComplaint('XF-TO-CONVERT'),
      }),
    ).toEqual({ ok: true, data: 'XF-TO-CONVERT' })

    expect(await ipc('complaint:list', { category: '1' })).toMatchObject({
      ok: true,
      data: { total: 2 },
    })
    expect(await ipc('complaint:get', 'XF-IPC')).toMatchObject({
      ok: true,
      data: { OriginalCode: 'XF-IPC' },
    })
    expect(await ipc('complaint:nextCode', 'letter')).toMatchObject({ ok: true })
    expect(await ipc('complaint:clueOptions', { keyword: 'IPC' })).toMatchObject({
      ok: true,
      data: { total: 1 },
    })
    expect(await ipc('complaint:assign', { codes: ['XF-IPC'], clueCode: 'XS-IPC' })).toEqual({
      ok: true,
      data: 1,
    })
    expect(await ipc('complaint:letters', 'XS-IPC')).toMatchObject({
      ok: true,
      data: [{ OriginalCode: 'XF-IPC' }],
    })
    expect(await ipc('complaint:assign', { codes: ['XF-IPC'], clueCode: null })).toEqual({
      ok: true,
      data: 1,
    })

    expect(
      await ipc('complaint:convert', { code: 'XF-TO-CONVERT', mode: 'basic' }),
    ).toMatchObject({ ok: true, data: expect.stringMatching(/^XS/) })
    expect(await ipc('complaint:cancelConvert', 'XF-TO-CONVERT')).toMatchObject({ ok: true })

    expect(
      await ipc('complaint:save', {
        isNew: false,
        data: { ...letter, ProblemSummary: 'IPC 修改' },
      }),
    ).toEqual({ ok: true, data: 'XF-IPC' })
    expect(
      await ipc('complaint:handle', {
        data: { ...letter, DisposeMethod: '初步核实', IsCompleted: '否' },
      }),
    ).toEqual({ ok: true, data: 'XF-IPC' })
    expect(await ipc('complaint:delete', ['XF-IPC'])).toEqual({ ok: true, data: true })
    expect(await ipc('complaint:restore', ['XF-IPC'])).toEqual({ ok: true, data: 1 })

    const classes = await ipc('dict:classes')
    expect(classes.ok).toBe(true)
    expect(classes.data.length).toBeGreaterThanOrEqual(17)
    const sourceClass = classes.data.find((item: { ClassName: string }) => item.ClassName === '线索来源')
    expect(await ipc('dict:items', sourceClass.Id)).toMatchObject({ ok: true })
    expect(await ipc('dict:options', '线索来源')).toMatchObject({ ok: true })
    expect(await ipc('dict:labels', '信访类别')).toMatchObject({ ok: true })

    const createdClass = await ipc('dict:class:save', {
      className: 'IPC 测试分类',
      description: '自动化测试',
    })
    expect(createdClass).toMatchObject({ ok: true })
    const classId = createdClass.data
    const createdItem = await ipc('dict:item:save', {
      classId,
      parentId: null,
      itemKey: 'IPC_ITEM',
      itemValue: 'IPC 字典项',
      sortOrder: 1,
      description: '',
    })
    expect(createdItem).toMatchObject({ ok: true })
    expect(await ipc('dict:item:delete', createdItem.data.id)).toEqual({ ok: true, data: true })
    expect(await ipc('dict:class:delete', classId)).toEqual({ ok: true, data: true })
  })

  it('covers attachments, users, logs and statistics', async () => {
    await loginAdmin()
    const source = path.join(runtime.root, 'attachment.txt')
    fs.writeFileSync(source, 'ipc attachment')
    const downloadDir = path.join(runtime.root, 'downloads-target')
    fs.mkdirSync(downloadDir, { recursive: true })
    queueOpenDialog(
      { canceled: false, filePaths: [source] },
      { canceled: false, filePaths: [downloadDir] },
    )
    expect(await ipc('attachment:pick')).toEqual({ ok: true, data: [source] })

    await ipc('complaint:save', {
      isNew: true,
      data: makeComplaint('XF-ATT-IPC'),
    })
    const addedForRecord = await ipc('attachment:add', {
      code: 'XF-ATT-IPC',
      files: [{ path: source, name: 'attachment.txt', size: 14, type: 'TXT' }],
    })
    expect(addedForRecord).toMatchObject({ ok: true })
    const attachmentId = addedForRecord.data[0]
    expect(await ipc('attachment:list', 'XF-ATT-IPC')).toMatchObject({
      ok: true,
      data: [{ Id: attachmentId }],
    })
    expect(await ipc('attachment:open', attachmentId)).toEqual({ ok: true, data: true })
    expect(await ipc('attachment:download', [attachmentId])).toEqual({ ok: true, data: 1 })
    expect(await ipc('attachment:delete', [attachmentId])).toEqual({ ok: true, data: true })

    expect(await ipc('users:list')).toMatchObject({ ok: true })
    const createdUser = await ipc('users:save', {
      username: 'ipc-user',
      password: TEST_USER_PASSWORD,
      realName: 'IPC 用户',
      role: 'User',
      department: '测试部',
      email: 'user@example.test',
      phone: '13900000000',
      isActive: 1,
    })
    expect(createdUser).toMatchObject({ ok: true })
    const userId = createdUser.data
    expect(
      await ipc('users:save', {
        id: userId,
        username: 'ipc-user',
        realName: 'IPC 用户修改',
        role: 'User',
        department: '测试部',
        email: '',
        phone: '',
        isActive: 1,
      }),
    ).toEqual({ ok: true, data: userId })
    expect(
      await ipc('users:resetPassword', { id: userId, password: TEST_USER_PASSWORD }),
    ).toEqual({ ok: true, data: true })
    expect(await ipc('users:delete', userId)).toEqual({ ok: true, data: true })
    expect(await ipc('users:list', { deleted: true })).toMatchObject({
      ok: true,
      data: [{ Id: userId }],
    })
    expect(await ipc('users:restore', userId)).toEqual({ ok: true, data: 1 })

    expect(await ipc('logs:list', { pageSize: 5 })).toMatchObject({ ok: true })
    expect(await ipc('logs:facets')).toMatchObject({ ok: true })
    const range = { mode: 'year', year: new Date().getFullYear() }
    expect(await ipc('stats:overview', range)).toMatchObject({ ok: true })
    expect(await ipc('stats:monthly', range)).toMatchObject({ ok: true })
    expect(await ipc('stats:dashboard', range)).toMatchObject({ ok: true })
    expect(await ipc('stats:report', range)).toMatchObject({ ok: true })
    expect(await ipc('stats:groups', 'ClueSource', range)).toMatchObject({ ok: true })
    expect(await ipc('stats:periods')).toMatchObject({ ok: true })
  })

  it('covers import, print, export and backup/restore', async () => {
    await loginAdmin()
    await ipc('complaint:save', {
      isNew: true,
      data: makeComplaint('XF-OUTPUT'),
    })

    expect(await ipc('import:template')).toMatchObject({
      ok: true,
      data: expect.stringMatching(/\.xlsx$/),
    })
    const importFile = path.join(runtime.root, 'import-data.xlsx')
    fs.writeFileSync(importFile, buildImportTemplate())
    queueOpenDialog({ canceled: false, filePaths: [importFile] })
    expect(await ipc('import:complaints')).toMatchObject({
      ok: true,
      data: { imported: 2, skipped: 0, failed: 0, canceled: false },
    })

    expect(await ipc('print:complaint', 'XF-OUTPUT')).toEqual({ ok: true, data: true })
    expect(await ipc('print:list', { category: '1' })).toEqual({ ok: true, data: true })
    expect(await ipc('export:columns')).toMatchObject({ ok: true })
    expect(await ipc('export:preview', { codes: ['XF-OUTPUT'] })).toMatchObject({
      ok: true,
      data: { total: 1 },
    })
    expect(
      await ipc('export:complaints', {
        codes: ['XF-OUTPUT'],
        columns: ['原始编号', '姓名'],
      }),
    ).toMatchObject({ ok: true, data: expect.stringMatching(/\.xlsx$/) })
    expect(await ipc('export:logs', {})).toMatchObject({
      ok: true,
      data: expect.stringMatching(/\.xlsx$/),
    })
    expect(await ipc('export:stats')).toMatchObject({
      ok: true,
      data: expect.stringMatching(/\.xlsx$/),
    })
    expect(await ipc('export:home')).toMatchObject({
      ok: true,
      data: expect.stringMatching(/\.pdf$/),
    })

    const backupParent = path.join(runtime.root, 'backup-target')
    fs.mkdirSync(backupParent, { recursive: true })
    queueOpenDialog({ canceled: false, filePaths: [backupParent] })
    const backup = await ipc('backup:create')
    expect(backup).toMatchObject({ ok: true, data: { files: expect.any(Number) } })
    queueOpenDialog({ canceled: false, filePaths: [backup.data.path] })
    expect(await ipc('backup:restore')).toMatchObject({ ok: true, data: { path: backup.data.path } })
  })
})
