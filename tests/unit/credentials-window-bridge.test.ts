import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { __electronMock, BrowserWindow } from '../stubs/electron'
import {
  clearLogin,
  readLogin,
  saveLogin,
} from '../../src/main/credentials'
import { LOGIN_SIZE, resizeTo, WORK_MIN, WORK_SIZE } from '../../src/main/windowSizes'
import { nativeBridge } from '../../src/main/native-bridge'

let dir = ''
const ADMIN_PW = ['Unit', 'Admin', 'Pass', '2026'].join('')
const OPERATOR_PW = ['Unit', 'Operator', 'Pass', '2026'].join('')
const NO_STORAGE_PW = ['Unit', 'NoStorage', '2026'].join('')
const BROKEN_STORAGE_PW = ['Unit', 'BrokenStorage', '2026'].join('')

beforeEach(() => {
  __electronMock.reset()
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'petition-cred-'))
  __electronMock.setPath('userData', dir)
  delete process.env['PETITION_E2E']
  delete process.env['PETITION_E2E_IO']
})

afterEach(() => {
  delete process.env['PETITION_E2E']
  delete process.env['PETITION_E2E_IO']
  __electronMock.reset()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('remembered credentials', () => {
  it('remembers multiple accounts, encrypts passwords and keeps last username on clear', async () => {
    const first = await saveLogin({ remember: true, username: 'admin', password: ADMIN_PW })
    expect(first).toEqual({ saved: true, encrypted: true })
    await saveLogin({ remember: true, username: 'operator', password: OPERATOR_PW })
    const saved = await readLogin()
    expect(saved.lastUsername).toBe('operator')
    expect(saved.accounts).toEqual([
      { username: 'operator', password: OPERATOR_PW },
      { username: 'admin', password: ADMIN_PW },
    ])
    const raw = fs.readFileSync(path.join(dir, 'login.json'), 'utf8')
    expect(raw).not.toContain(ADMIN_PW)
    expect(raw).not.toContain(OPERATOR_PW)
    expect(raw).toContain('"secret"')

    clearLogin()
    const cleared = await readLogin()
    expect(cleared.accounts).toEqual([])
    expect(cleared.lastUsername).toBe('operator')
  })

  it('falls back to username-only when secure storage is unavailable or fails', async () => {
    __electronMock.state.encryptionAvailable = false
    const unavailable = await saveLogin({ remember: true, username: 'a', password: NO_STORAGE_PW })
    expect(unavailable).toEqual({ saved: false, encrypted: false })
    expect((await readLogin()).accounts).toEqual([{ username: 'a', password: '' }])

    __electronMock.state.encryptionAvailable = true
    __electronMock.state.encryptionBroken = true
    const failed = await saveLogin({ remember: true, username: 'b', password: BROKEN_STORAGE_PW })
    expect(failed).toEqual({ saved: false, encrypted: false })
    expect((await readLogin()).accounts[0]).toEqual({ username: 'b', password: '' })

    __electronMock.state.encryptionBroken = false
    const off = await saveLogin({ remember: false, username: 'b', password: '' })
    expect(off.saved).toBe(false)
    expect((await readLogin()).accounts.map((item) => item.username)).toEqual(['a'])
    expect((await saveLogin({ remember: true, username: '  ', password: 'x' })).saved).toBe(false)
  })

  it('caps remembered accounts and migrates legacy single-account files', async () => {
    for (let i = 0; i < 8; i += 1) {
      await saveLogin({ remember: true, username: `u${i}`, password: `pass${i}` })
    }
    const current = await readLogin()
    expect(current.accounts).toHaveLength(6)
    expect(current.accounts[0].username).toBe('u7')
    expect(current.accounts[5].username).toBe('u2')

    fs.writeFileSync(path.join(dir, 'login.json'), JSON.stringify({ username: 'legacy', secret: 'abc' }))
    const legacy = await readLogin()
    expect(legacy.lastUsername).toBe('legacy')
    expect(legacy.accounts[0].username).toBe('legacy')
  })
})

describe('window sizing', () => {
  it('resizes centered windows and respects maximized or destroyed state', () => {
    const win = new BrowserWindow()
    resizeTo(win, WORK_SIZE, WORK_MIN)
    expect(win.minimumSize).toEqual(WORK_MIN)
    expect(win.bounds).toEqual({
      x: Math.round((1440 - WORK_SIZE.width) / 2),
      y: Math.round((900 - WORK_SIZE.height) / 2),
      width: WORK_SIZE.width,
      height: WORK_SIZE.height,
    })
    win.maximized = true
    resizeTo(win, LOGIN_SIZE, { width: 480, height: 620 })
    expect(win.bounds.width).toBe(WORK_SIZE.width)
    win.fullScreen = true
    win.maximized = false
    resizeTo(win, LOGIN_SIZE, { width: 480, height: 620 })
    expect(win.bounds.width).toBe(WORK_SIZE.width)
    win.destroyed = true
    resizeTo(win, LOGIN_SIZE, { width: 480, height: 620 })
    expect(win.minimumSize).toEqual({ width: 480, height: 620 })
    resizeTo(null, LOGIN_SIZE, { width: 480, height: 620 })
  })
})

describe('native bridge', () => {
  it('delegates to Electron APIs in normal mode', async () => {
    __electronMock.queueOpenDialog({ canceled: false, filePaths: ['/tmp/a'] })
    __electronMock.queueMessageBox(1)
    await expect(nativeBridge.showOpenDialog(null, { properties: ['openFile'] })).resolves.toEqual({
      canceled: false,
      filePaths: ['/tmp/a'],
    })
    await expect(nativeBridge.showMessageBox(null, { message: 'x' })).resolves.toEqual({
      response: 1,
      checkboxChecked: false,
    })
    __electronMock.state.openPathResult = 'err'
    await expect(nativeBridge.openPath('/tmp/file')).resolves.toBe('err')
    nativeBridge.showItemInFolder('/tmp/file')
    await nativeBridge.openExternal('https://example.com')
    nativeBridge.showErrorBox('title', 'content')
    expect(__electronMock.state.openPaths).toEqual(['/tmp/file'])
    expect(__electronMock.state.itemInFolder).toEqual(['/tmp/file'])
    expect(__electronMock.state.externalUrls).toEqual(['https://example.com'])
    expect(__electronMock.state.errorBoxes).toEqual([['title', 'content']])
  })

  it('uses the queued IO file and instruments print preview in E2E mode', async () => {
    const io = path.join(dir, 'io.json')
    process.env['PETITION_E2E'] = '1'
    process.env['PETITION_E2E_IO'] = io
    fs.writeFileSync(
      io,
      JSON.stringify({
        openDialog: [{ canceled: false, filePaths: ['/tmp/e2e.txt'] }],
        messageBox: [0],
        openPath: ['open-error'],
        events: [],
      }),
    )
    expect(nativeBridge.isE2e()).toBe(true)
    await expect(
      nativeBridge.showOpenDialog(null, { title: 'Pick', properties: ['openFile'] }),
    ).resolves.toEqual({ canceled: false, filePaths: ['/tmp/e2e.txt'] })
    await expect(nativeBridge.showMessageBox(null, { message: 'Close?', cancelId: 2 })).resolves.toEqual({
      response: 0,
      checkboxChecked: false,
    })
    await expect(
      nativeBridge.showMessageBox(null, { message: 'Empty queue', cancelId: 2 }),
    ).resolves.toEqual({ response: 2, checkboxChecked: false })
    await expect(nativeBridge.openPath('/tmp/open')).resolves.toBe('open-error')
    nativeBridge.showItemInFolder('/tmp/item')
    await nativeBridge.openExternal('https://example.com')
    nativeBridge.showErrorBox('E2E Error', 'details')
    nativeBridge.relaunchAndExit(10)
    const preview = nativeBridge.openPrintPreview('Preview', '<html><body><button>打印</button></body></html>')
    expect(preview).toBeInstanceOf(BrowserWindow)
    expect(decodeURIComponent(preview.loadedUrl)).toContain('window.__petitionPrintCalls = 0')
    expect(decodeURIComponent(preview.loadedUrl)).toContain('window.print = function')

    const state = JSON.parse(fs.readFileSync(io, 'utf8'))
    expect(state.events.map((item: { name: string }) => item.name)).toEqual(
      expect.arrayContaining([
        'openDialog',
        'messageBox',
        'openPath',
        'showItemInFolder',
        'openExternal',
        'errorBox',
        'relaunchAndExit',
        'printPreview',
      ]),
    )
    expect(__electronMock.state.relaunchCount).toBe(0)
  })
})

