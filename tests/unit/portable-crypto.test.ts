import { describe, expect, it, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  canWriteDir,
  migrateLegacyData,
  portableDataDir,
  portableRoot,
} from '../../src/main/portable'
import {
  hashPassword,
  isHashed,
  verifyPassword,
} from '../../src/main/password'
import { hashPassword as oldHash, newToken, verifyPassword as oldVerify } from '../../src/main/auth'

const tempDirs: string[] = []

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'petition-portable-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('portable paths and migration', () => {
  it('resolves portable root for dev, Windows, macOS and Linux', () => {
    const winPortable = {
      isPackaged: true,
      exePath: 'C:\\Temp\\app\\Petition.exe',
      appPath: 'C:\\Temp\\app\\resources\\app.asar',
      platform: 'win32' as const,
      portableExecutableDir: 'D:\\U盘\\Petition',
    }
    expect(portableRoot(winPortable)).toBe(path.resolve('D:\\U盘\\Petition'))
    expect(portableDataDir(winPortable)).toBe(path.join(path.resolve('D:\\U盘\\Petition'), 'data'))
    expect(
      portableRoot({ ...winPortable, portableExecutableDir: '' }),
    ).toBe(path.dirname('C:\\Temp\\app\\Petition.exe'))
    expect(
      portableRoot({
        isPackaged: true,
        exePath: '/Applications/Petition.app/Contents/MacOS/Petition',
        appPath: '/Applications/Petition.app/Contents/Resources/app.asar',
        platform: 'darwin',
      }),
    ).toBe('/Applications')
    expect(
      portableRoot({
        isPackaged: true,
        exePath: '/opt/petition/Petition',
        appPath: '/opt/petition/resources/app.asar',
        platform: 'linux',
      }),
    ).toBe('/opt/petition')
    expect(
      portableRoot({
        isPackaged: false,
        exePath: '/tmp/electron',
        appPath: '/work/repo',
        platform: 'darwin',
      }),
    ).toBe('/work/repo')
  })

  it('probes writable directories safely', () => {
    const root = tempDir()
    const writable = path.join(root, 'writable')
    expect(canWriteDir(writable)).toBe(true)
    expect(fs.existsSync(writable)).toBe(true)
    const file = path.join(root, 'file')
    fs.writeFileSync(file, 'x')
    expect(canWriteDir(path.join(file, 'nested'))).toBe(false)
  })

  it('migrates legacy database, settings and attachments without overwriting', () => {
    const root = tempDir()
    const from = path.join(root, 'legacy')
    const to = path.join(root, 'portable', 'data')
    fs.mkdirSync(path.join(from, 'Attachments'), { recursive: true })
    fs.writeFileSync(path.join(from, 'petition.db'), 'db')
    fs.writeFileSync(path.join(from, 'settings.json'), '{}')
    fs.writeFileSync(path.join(from, 'login.json'), '{}')
    fs.writeFileSync(path.join(from, 'Attachments', 'a.txt'), 'hello')

    const moved = migrateLegacyData(from, to)
    expect(moved).toEqual(expect.arrayContaining(['petition.db', 'settings.json', 'login.json', 'Attachments/']))
    expect(fs.readFileSync(path.join(to, 'petition.db'), 'utf8')).toBe('db')
    expect(fs.readFileSync(path.join(to, 'Attachments', 'a.txt'), 'utf8')).toBe('hello')

    expect(migrateLegacyData(from, from)).toEqual([])
    expect(migrateLegacyData(path.join(root, 'missing'), to)).toEqual([])
    expect(migrateLegacyData(from, to)).toEqual([])

    fs.writeFileSync(path.join(to, 'petition.db'), 'new')
    fs.writeFileSync(path.join(from, 'petition.db'), 'old')
    expect(migrateLegacyData(from, to)).toEqual([])
    expect(fs.readFileSync(path.join(to, 'petition.db'), 'utf8')).toBe('new')
  })
})

describe('password hashing', () => {
  it('hashes and verifies scrypt passwords', () => {
    const stored = hashPassword('TestPass123!')
    expect(stored).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/)
    expect(isHashed(stored)).toBe(true)
    expect(verifyPassword('TestPass123!', stored)).toEqual({ ok: true, legacy: false })
    expect(verifyPassword('wrong', stored)).toEqual({ ok: false, legacy: false })
    expect(isHashed('plain')).toBe(false)
    expect(isHashed(null)).toBe(false)
  })

  it('handles legacy plaintext and malformed hashes', () => {
    expect(verifyPassword('legacy', 'legacy')).toEqual({ ok: true, legacy: true })
    expect(verifyPassword('x', 'legacy')).toEqual({ ok: false, legacy: true })
    expect(verifyPassword('x', null)).toEqual({ ok: false, legacy: false })
    expect(verifyPassword('x', 'scrypt$broken')).toEqual({ ok: false, legacy: false })
    expect(verifyPassword('x', 'scrypt$zz$zz')).toEqual({ ok: false, legacy: false })
  })

  it('supports the legacy salt/hash verifier and tokens', () => {
    const hashed = oldHash('Secret123')
    expect(hashed.salt).toHaveLength(32)
    expect(hashed.hash).toHaveLength(128)
    expect(oldVerify('Secret123', hashed.salt, hashed.hash)).toBe(true)
    expect(oldVerify('wrong', hashed.salt, hashed.hash)).toBe(false)
    expect(oldVerify('x', 'bad', 'not-hex')).toBe(false)
    expect(newToken()).toMatch(/^[0-9a-f]{64}$/)
  })
})

