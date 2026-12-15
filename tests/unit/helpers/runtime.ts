import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { __electronMock } from '../../stubs/electron'
import { changePassword, closeDatabase, initDb } from '../../../src/main/db'

export const TEST_ADMIN_PASSWORD = ['Unit', 'Admin', 'Secret', '2026'].join('')
export const TEST_USER_PASSWORD = ['Unit', 'User', 'Secret', '2026'].join('')

export interface UnitRuntime {
  root: string
  dataDir: string
  attachmentsDir: string
  downloadsDir: string
  cleanup: () => void
}

export function setupRuntime(): UnitRuntime {
  __electronMock.reset()
  process.env['MALL_SQLITE_DRIVER'] = 'node:sqlite'
  delete process.env['PETITION_E2E']
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'petition-unit-'))
  const dataDir = path.join(root, 'data')
  const downloadsDir = path.join(root, 'downloads')
  const attachmentsDir = path.join(dataDir, 'Attachments')
  fs.mkdirSync(downloadsDir, { recursive: true })
  __electronMock.setPath('userData', dataDir)
  __electronMock.setPath('downloads', downloadsDir)
  __electronMock.setPath('appData', path.join(root, 'appData'))
  __electronMock.setPath('exe', path.join(root, 'Petition'))
  __electronMock.setPath('appPath', root)
  __electronMock.setVersion('0.4.2')
  initDb()
  changePassword(1, TEST_ADMIN_PASSWORD)
  return {
    root,
    dataDir,
    attachmentsDir,
    downloadsDir,
    cleanup: () => {
      closeDatabase()
      __electronMock.reset()
      fs.rmSync(root, { recursive: true, force: true })
    },
  }
}

export function makeComplaint(
  code: string,
  overrides: Record<string, unknown> = {},
): Record<string, any> {
  return {
    OriginalCode: code,
    OriginalCodeAlias: undefined,
    Category: '信访件',
    ReceiveTime: '2026-03-10 09:30:00',
    TargetType: '个人',
    TargetName: '测试对象',
    IdCard: '',
    ProblemSummary: '测试问题摘要',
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
}

