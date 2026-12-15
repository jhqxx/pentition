import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  addAttachment,
  addLog,
  assignToClue,
  attachmentDir,
  cancelLetterConvert,
  changePassword,
  checkpoint,
  clueOptions,
  complaintsForExport,
  convertLetterToClue,
  convertedCodes,
  copyAttachmentTo,
  dashboardStats,
  deleteAttachments,
  deleteComplaints,
  deleteDictClass,
  deleteDictItem,
  deleteUser,
  dictCanonicalMap,
  dictLabelMap,
  dictOptions,
  findUserByLogin,
  getAttachment,
  getComplaint,
  getDictItem,
  getPaths,
  getUserById,
  groupStats,
  isSystemDictClass,
  kindOfCategory,
  lettersOfClue,
  listAttachments,
  listComplaints,
  listDictClasses,
  listDictItems,
  listLogs,
  listTargets,
  listUsers,
  logFacets,
  logsForExport,
  migrateTargets,
  monthlyStats,
  nextOriginalCode,
  normalizeAttachmentPaths,
  normalizeDictStoredValues,
  organizeAttachments,
  overviewStats,
  periodOptions,
  reloadDb,
  reportStats,
  resolveStoredPath,
  restoreComplaints,
  restoreUser,
  saveComplaint,
  saveDictClass,
  saveDictItem,
  saveUser,
  snapshotTo,
  SYSTEM_DICT_CLASS_NAMES,
  syncDictReferences,
  syncTimelinessNow,
  tabCounts,
  targetsForCodes,
  toSessionUser,
  touchLogin,
  updateProfile,
  upgradePlainPasswords,
  type ComplaintFilter,
} from '../../src/main/db'
import { openDatabase } from '../../src/main/sqlite-driver'
import { TEST_ADMIN_PASSWORD, TEST_USER_PASSWORD, makeComplaint, setupRuntime, type UnitRuntime } from './helpers/runtime'

let runtime: UnitRuntime

beforeEach(() => {
  runtime = setupRuntime()
})

afterEach(() => {
  runtime.cleanup()
})

function currentYear(): number {
  return new Date().getFullYear()
}

describe('seed, users and authentication', () => {
  it('ships only the base seed and authenticates with scrypt hashes', () => {
    checkpoint()
    const raw = new DatabaseSync(path.join(runtime.dataDir, 'petition.db'), { readOnly: true })
    try {
      const count = (table: string) => Number((raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n)
      expect(count('Users')).toBe(1)
      expect(count('DictionaryClass')).toBe(17)
      expect(count('DictionaryItem')).toBe(94)
      expect(count('Complaint')).toBe(0)
      expect(count('Clue')).toBe(0)
      expect(count('ComplaintAttachment')).toBe(0)
      expect(count('OperationLog')).toBe(0)
    } finally {
      raw.close()
    }
    const admin = findUserByLogin('admin', TEST_ADMIN_PASSWORD)
    expect(admin?.Role).toBe('Admin')
    expect(findUserByLogin('admin', 'wrong-password')).toBeNull()
    expect(findUserByLogin('missing', TEST_ADMIN_PASSWORD)).toBeNull()
    expect(toSessionUser(admin!)).toMatchObject({ id: 1, username: 'admin', role: 'Admin' })
    touchLogin(1, '127.0.0.1')
    expect(getUserById(1)?.LastLoginTime).toBeTruthy()
  })

  it('manages users, profile updates, password changes and legacy upgrades', () => {
    const userId = saveUser({
      username: 'operator',
      password: TEST_USER_PASSWORD,
      realName: '经办人',
      role: 'User',
      department: '审查部',
      email: 'op@example.com',
      phone: '13800000000',
      isActive: 1,
    })
    expect(listUsers().map((user) => user.Username)).toEqual(['admin', 'operator'])
    expect(listUsers(true)).toEqual([])
    expect(() =>
      saveUser({
        username: 'operator',
        password: TEST_USER_PASSWORD,
        realName: '重复',
        role: 'User',
        department: '',
        email: '',
        phone: '',
        isActive: 1,
      }),
    ).toThrow()
    updateProfile({ id: userId, realName: '新姓名', department: '新部门', email: 'new@example.com', phone: '139' })
    expect(getUserById(userId)).toMatchObject({ RealName: '新姓名', Department: '新部门' })
    changePassword(userId, 'ChangedPass123!')
    expect(findUserByLogin('operator', 'ChangedPass123!')?.Id).toBe(userId)
    deleteUser(userId)
    expect(getUserById(userId)).toBeNull()
    expect(listUsers(true).map((user) => user.Id)).toEqual([userId])
    expect(findUserByLogin('operator', 'ChangedPass123!')).toBeNull()
    expect(restoreUser(userId)).toBe(1)
    expect(restoreUser(userId)).toBe(0)
    expect(getUserById(userId)?.IsActive).toBe(1)

    const legacyPlainPassword = ['Legacy', 'Plain', '123'].join('')
    checkpoint()
    const raw = new DatabaseSync(path.join(runtime.dataDir, 'petition.db'))
    raw.prepare('UPDATE Users SET Password = @password WHERE Id = 1').run({ password: legacyPlainPassword })
    raw.close()
    expect(upgradePlainPasswords()).toBe(1)
    expect(upgradePlainPasswords()).toBe(0)
    expect(findUserByLogin('admin', legacyPlainPassword)?.Id).toBe(1)
  })
})

describe('complaints, clues, targets and conversions', () => {
  it('creates, validates, updates, filters, paginates, deletes and restores records', () => {
    const letterCode = nextOriginalCode('letter')
    const clueCode = nextOriginalCode('clue')
    expect(letterCode).toMatch(/^XF\d{8}001$/)
    expect(clueCode).toMatch(/^XS\d{8}001$/)

    saveComplaint(
      {
        ...makeComplaint(letterCode, {
          ReceiveTime: `${currentYear()}-02-03 10:00:00`,
          ProblemSummary: '违规发放补贴',
          DisposeForm: '第一种形态,第二种形态',
          DisposeTime: `${currentYear()}-02-04 10:00:00`,
          DisposeMethod: '谈话函询',
          MainHandler: '李主办',
        }),
        Targets: [
          { TargetType: '个人', TargetName: '张三', IdCard: '110101199001011234', Gender: '男', TargetRank: '单位中层正职' },
          { TargetType: '个人', TargetName: '李四', OrganizationName: '某部门', PoliticalStatus: '中共党员' },
        ],
      },
      true,
    )
    saveComplaint(
      makeComplaint('XF-MANUAL-002', {
        ReceiveTime: `${currentYear()}-02-05 10:00:00`,
        ProblemSummary: '匿名反映招标问题',
        ReportForm: '匿名',
        IsCompleted: '是',
        CompleteTime: `${currentYear()}-02-06 10:00:00`,
        DisposeForm: '第三种形态',
        DisposeMethod: '暂存待查',
        MainHandler: '',
      }),
      true,
    )
    saveComplaint(
      makeComplaint(clueCode, {
        Category: '问题线索',
        ReceiveTime: `${currentYear()}-02-07 10:00:00`,
        ProblemSummary: '线索摘要',
        DisposeMethod: '',
        DisposeForm: '',
        IsCompleted: '否',
        ParentCode: 'should-be-cleared',
        ClueSource: '监督检查中发现',
        UndertakeDept: '监督检查一部',
      }),
      true,
    )

    const detail = getComplaint(letterCode)
    expect(detail?.Targets).toHaveLength(2)
    expect(detail?.Targets?.[0].TargetName).toBe('张三')
    expect(detail?.Targets?.[1].PoliticalStatus).toBe('中共党员')
    expect(targetsForCodes([letterCode, clueCode])[letterCode]).toHaveLength(2)
    expect(listTargets(letterCode)).toHaveLength(2)
    expect(getComplaint('not-found')).toBeNull()

    const all = listComplaints({ category: '1', includeDeleted: false })
    expect(all.total).toBe(2)
    expect(all.rows.find((row) => row.OriginalCode === letterCode)?.TargetCount).toBe(2)
    expect(tabCounts({ category: '1' })).toMatchObject({ all: 2, real: 1, anonymous: 1, completed: 1 })

    const filters: ComplaintFilter[] = [
      { category: '1', keyword: '违规' },
      { category: '1', tab: 'real' },
      { category: '1', tab: 'anonymous' },
      { category: '1', tab: 'processing' },
      { category: '1', tab: 'completed' },
      { category: '1', tab: 'overdue' },
      { category: '1', late: '1' },
      { category: '1', disposeForm: '第三种形态' },
      { category: '0', state: 'idle' },
      { category: '0', method: '__blank__' },
      { category: '0', period: `${currentYear()}` },
      { category: '1', page: 2, pageSize: 1 },
      { category: '1', pageSize: 999 },
    ]
    for (const filter of filters) expect(() => listComplaints(filter)).not.toThrow()
    expect(listComplaints({ category: '1', keyword: '匿名' }).total).toBe(1)
    expect(listComplaints({ category: '1', tab: 'anonymous' }).rows[0].OriginalCode).toBe('XF-MANUAL-002')
    expect(listComplaints({ category: '0', tab: 'all' }).rows[0].OriginalCode).toBe(clueCode)

    expect(() =>
      saveComplaint(makeComplaint('XF-UNIT-BAD', { TargetType: '单位', OrganizationName: '' }), true),
    ).toThrow('单位名称必填')
    expect(() => saveComplaint({ ...makeComplaint(letterCode), Category: '问题线索' }, false)).toThrow(
      '不能直接改类别',
    )

    saveComplaint({ ...makeComplaint(letterCode, { ProblemSummary: '已修改', DisposeMethod: '初步核实' }), Targets: [] }, false)
    expect(getComplaint(letterCode)?.ProblemSummary).toBe('已修改')
    expect(listTargets(letterCode)).toHaveLength(0)

    deleteComplaints([letterCode])
    expect(listComplaints({ category: '1' }).total).toBe(1)
    expect(listComplaints({ category: '1', deleted: true }).total).toBe(1)
    saveComplaint({ ...makeComplaint(letterCode), ProblemSummary: '从回收站同编号恢复' }, true)
    expect(listComplaints({ category: '1', deleted: true }).total).toBe(0)
    deleteComplaints(['unknown-code'])
    expect(restoreComplaints([letterCode, 'unknown-code'])).toBe(0)
    deleteComplaints([letterCode])
    expect(restoreComplaints([letterCode])).toBe(1)
    deleteComplaints([])
    expect(restoreComplaints([])).toBe(0)

    expect(kindOfCategory('0')).toBe('clue')
    expect(kindOfCategory('信访件')).toBe('letter')
    expect(kindOfCategory('other')).toBe('letter')
    expect(nextOriginalCode('letter')).toMatch(/002$/)
  })

  it('links, converts, cancels conversions and exports complaint scopes', () => {
    saveComplaint(makeComplaint('XF-A', { ReceiveTime: `${currentYear()}-03-01 10:00:00` }), true)
    saveComplaint(makeComplaint('XF-B', { ReceiveTime: `${currentYear()}-03-02 10:00:00` }), true)
    saveComplaint(
      makeComplaint('XS-A', {
        Category: '问题线索',
        ReceiveTime: `${currentYear()}-03-03 10:00:00`,
        TargetName: '线索对象',
        DisposeForm: '第一种形态',
        DisposeMethod: '谈话函询',
      }),
      true,
    )
    const clue = getComplaint('XS-A')!
    expect(clueOptions().total).toBe(1)
    expect(clueOptions({ keyword: '线索对象', limit: 5 }).items[0].code).toBe('XS-A')
    expect(clueOptions({ keyword: '不存在' }).items).toEqual([])

    expect(assignToClue(['XF-A'], 'XS-A')).toBe(1)
    expect(lettersOfClue('XS-A').map((row) => row.OriginalCode)).toEqual(['XF-A'])
    expect(() => assignToClue(['XF-B'], 'XF-A')).toThrow('只能归并到问题线索')
    expect(() => assignToClue(['XF-B'], 'NOPE')).toThrow('线索不存在')
    expect(assignToClue([], null)).toBe(0)
    expect(() => cancelLetterConvert('XF-A')).toThrow('该关联不是由「转线索」生成的')
    expect(() => cancelLetterConvert('NOPE')).toThrow('信访件不存在')
    expect(assignToClue(['XF-A'], null)).toBe(1)
    expect(assignToClue(['XF-A'], 'XS-A')).toBe(1)

    const basic = convertLetterToClue('XF-B', 'basic')
    expect(basic).toMatch(/^XS/)
    expect(getComplaint(basic)?.Category).toBe('问题线索')
    expect(getComplaint('XF-B')?.ParentCode).toBe(basic)
    expect(convertedCodes(['XF-B'])).toEqual(['XF-B'])
    expect(convertedCodes(['XF-A'])).toEqual([])
    expect(convertedCodes([])).toEqual([])
    expect(() => convertLetterToClue('XF-B', 'full')).toThrow('已关联线索')
    expect(() => convertLetterToClue('NOPE', 'basic')).toThrow('信访件不存在')
    saveComplaint(makeComplaint('XF-C', { ProblemSummary: 'full mode' }), true)
    const full = convertLetterToClue('XF-C', 'full')
    expect(getComplaint(full)?.ProblemSummary).toBe('full mode')
    expect(cancelLetterConvert('XF-B')).toBe(basic)
    expect(getComplaint('XF-B')?.ParentCode).toBeNull()
    expect(() => cancelLetterConvert('XF-B')).toThrow('未转线索')

    expect(complaintsForExport(['XS-A']).map((row) => row.OriginalCode)).toEqual(['XS-A'])
    expect(complaintsForExport(undefined, '0').every((row) => row.Category === '问题线索')).toBe(true)
    expect(complaintsForExport(undefined, undefined, { category: '1', keyword: 'XF' }).length).toBeGreaterThan(0)
    expect(complaintsForExport().length).toBeGreaterThan(0)
  })

  it('syncs timeliness and migrates targets for legacy rows', () => {
    saveComplaint(
      makeComplaint('XF-OLD', {
        ReceiveTime: '2020-01-01 00:00:00',
        Deadline: '2020-02-01 00:00:00',
        IsCompleted: '否',
      }),
      true,
    )
    saveComplaint(
      makeComplaint('XF-LATE', {
        ReceiveTime: '2020-01-01 00:00:00',
        Deadline: '2020-02-01 00:00:00',
        IsCompleted: '是',
        CompleteTime: '2020-03-01 00:00:00',
      }),
      true,
    )
    expect(syncTimelinessNow()).toBeGreaterThanOrEqual(0)
    const overdue = getComplaint('XF-OLD')!
    expect(overdue.IsOverdue).toBe('是')
    expect(getComplaint('XF-LATE')?.IsLateCompleted).toBe('是')

    checkpoint()
    const raw = new DatabaseSync(path.join(runtime.dataDir, 'petition.db'))
    raw
      .prepare(
        `INSERT INTO Complaint (OriginalCode, Category, ReceiveTime, TargetType, TargetName, ProblemSummary, CreateTime, UpdateTime)
         VALUES ('XF-LEGACY', '信访件', '2026-01-01 00:00:00', '个人', '老对象', '旧数据', '2026-01-01 00:00:00', '2026-01-01 00:00:00')`,
      )
      .run()
    raw.close()
    const handle = openDatabase(path.join(runtime.dataDir, 'petition.db'))
    try {
      expect(migrateTargets(handle)).toBe(3)
      expect(migrateTargets(handle)).toBe(0)
    } finally {
      handle.close()
    }
    expect(listTargets('XF-LEGACY')[0].TargetName).toBe('老对象')
  })
})

describe('dictionary management and data synchronization', () => {
  it('lists dictionaries, protects system classes and supports three-level items', () => {
    expect(isSystemDictClass('线索来源')).toBe(true)
    expect(SYSTEM_DICT_CLASS_NAMES.has('线索来源')).toBe(true)
    const classes = listDictClasses()
    expect(classes).toHaveLength(17)
    expect(classes[0].isSystem).toBe(true)
    expect(dictOptions('线索来源')[0]).toEqual({ label: '基层报送', value: '基层报送' })
    expect(dictLabelMap('信访类别')['0']).toBe('问题线索')
    expect(dictCanonicalMap('性别')['MAN']).toBe('男')

    const classId = saveDictClass({ className: '测试分类', description: '单元测试' })
    expect(listDictClasses().some((item) => item.Id === classId && !item.isSystem)).toBe(true)
    saveDictClass({ id: classId, className: '测试分类2', description: '已更新' })
    expect(listDictClasses().find((item) => item.Id === classId)?.ClassName).toBe('测试分类2')

    const rootId = saveDictItem({
      classId,
      parentId: null,
      itemKey: 'ROOT',
      itemValue: '根项',
      sortOrder: 1,
      description: '',
    }).id
    const childId = saveDictItem({
      classId,
      parentId: rootId,
      itemKey: 'CHILD',
      itemValue: '子项',
      sortOrder: 1,
      description: '',
    }).id
    const tree = listDictItems(classId)
    expect(tree[0].children?.[0].ItemValue).toBe('子项')
    expect(getDictItem(childId)?.ItemKey).toBe('CHILD')
    expect(dictOptions('测试分类2').map((item) => item.value)).toEqual(['根项', '子项'])
    expect(() =>
      saveDictItem({
        classId,
        parentId: rootId,
        itemKey: 'DUP',
        itemValue: '根项',
        sortOrder: 2,
        description: '',
      }),
    ).toThrow('相同的显示值')
    saveDictItem({
      id: childId,
      classId,
      parentId: rootId,
      itemKey: 'CHILD',
      itemValue: '子项改',
      sortOrder: 3,
      description: 'changed',
    })
    expect(getDictItem(childId)?.ItemValue).toBe('子项改')
    deleteDictItem(childId)
    expect(getDictItem(childId)).toBeNull()
    deleteDictClass(classId)
    expect(listDictItems(classId)).toEqual([])
    expect(() => deleteDictClass(classId)).toThrow('字典分类不存在')
    expect(() => deleteDictClass(classes[0].Id)).toThrow('预设字典')
  })

  it('synchronizes business values when a dictionary display value changes', () => {
    saveComplaint(
      makeComplaint('XF-DICT', {
        DisposeForm: '第一种形态,第二种形态',
        DisposeMethod: '谈话函询',
        ClueSource: '基层报送',
      }),
      true,
    )
    const classId = listDictClasses().find((item) => item.ClassName === '处置形态')!.Id
    const items = listDictItems(classId)
    const first = items.find((item) => item.ItemValue === '第一种形态')!
    const result = saveDictItem({
      id: first.Id,
      classId,
      parentId: null,
      itemKey: first.ItemKey,
      itemValue: '第一种形态（新）',
      sortOrder: first.SortOrder,
      description: first.Description ?? '',
    })
    expect(result.oldValue).toBe('第一种形态')
    expect(result.synced.some((hit) => hit.table === 'Complaint' && hit.updated === 1)).toBe(true)
    expect(getComplaint('XF-DICT')?.DisposeForm).toBe('第一种形态（新）,第二种形态')
    expect(syncDictReferences('不存在', 'a', 'b')).toEqual([])
    expect(syncDictReferences('处置形态', 'x', 'x')).toEqual([])
    expect(
      syncDictReferences('处置形态', '不存在的项', '任意'),
    ).toEqual([])

    saveDictItem({
      id: first.Id,
      classId,
      parentId: null,
      itemKey: first.ItemKey,
      itemValue: '第一种形态',
      sortOrder: first.SortOrder,
      description: '',
    })
    const systemItem = listDictItems(listDictClasses().find((item) => item.ClassName === '性别')!.Id)[0]
    expect(() => deleteDictItem(systemItem.Id)).toThrow('预设字典')
    expect(() => deleteDictItem(999999)).toThrow('字典项不存在')
  })
})

describe('attachments', () => {
  it('copies, normalizes, organizes and deletes attachments', () => {
    saveComplaint(makeComplaint('XF-ATT'), true)
    const source = path.join(runtime.root, 'source.txt')
    fs.writeFileSync(source, 'hello-attachment')
    const dir = attachmentDir('XF-ATT')
    const copied = copyAttachmentTo(source, dir)
    expect(fs.existsSync(copied)).toBe(true)
    const id = addAttachment({
      OriginalCode: 'XF-ATT',
      FileName: 'source.txt',
      FilePath: copied,
      FileSize: 16,
      FileType: 'TXT',
      UploadTime: '2026-01-01 00:00:00',
      Uploader: 'admin',
    })
    expect(listAttachments('XF-ATT')).toHaveLength(1)
    expect(resolveStoredPath(getAttachment(id)!.FilePath)).toBe(copied)
    expect(() =>
      addAttachment({
        OriginalCode: 'NOPE',
        FileName: 'x',
        FilePath: copied,
        FileSize: 1,
        FileType: 'TXT',
        UploadTime: '2026-01-01 00:00:00',
        Uploader: 'admin',
      }),
    ).toThrow('案件编号不存在')

    checkpoint()
    const raw = new DatabaseSync(path.join(runtime.dataDir, 'petition.db'))
    raw
      .prepare(
        `INSERT INTO ComplaintAttachment (OriginalCode, FileName, FilePath, FileSize, FileType, UploadTime)
         VALUES ('XF-ATT', 'win.txt', 'C:\\old\\Attachments\\win.txt', 1, 'TXT', '2026-01-01 00:00:00')`,
      )
      .run()
    raw.close()
    expect(normalizeAttachmentPaths()).toBeGreaterThanOrEqual(1)
    const winRow = listAttachments('XF-ATT').find((row) => row.FileName === 'win.txt')!
    expect(path.isAbsolute(winRow.FilePath)).toBe(false)
    expect(winRow.FilePath.replace(/\\/g, '/')).toContain('Attachments/win.txt')

    const flatFile = path.join(runtime.attachmentsDir, 'flat.txt')
    fs.writeFileSync(flatFile, 'flat')
    checkpoint()
    const raw2 = new DatabaseSync(path.join(runtime.dataDir, 'petition.db'))
    raw2
      .prepare(
        `INSERT INTO ComplaintAttachment (OriginalCode, FileName, FilePath, FileSize, FileType, UploadTime)
         VALUES ('XF-ATT', 'flat.txt', 'Attachments/flat.txt', 4, 'TXT', '2026-01-01 00:00:00')`,
      )
      .run()
    raw2.close()
    expect(organizeAttachments()).toBeGreaterThanOrEqual(1)
    expect(fs.existsSync(path.join(dir, 'flat.txt'))).toBe(true)

    deleteAttachments([id])
    expect(getAttachment(id)).toBeNull()
    deleteAttachments([])
  })
})

describe('statistics, logs and snapshots', () => {
  it('computes overview, dashboard, monthly, groups, periods and report data', () => {
    const y = currentYear()
    saveComplaint(
      makeComplaint('XF-S1', {
        ReceiveTime: `${y}-01-10 09:00:00`,
        ReportForm: '实名',
        IsCompleted: '是',
        CompleteTime: `${y}-02-01 09:00:00`,
        DisposeForm: '第一种形态',
        DisposeMethod: '谈话函询',
        MainHandler: '甲',
      }),
      true,
    )
    saveComplaint(
      makeComplaint('XF-S2', {
        ReceiveTime: `${y}-01-12 09:00:00`,
        ReportForm: '匿名',
        IsCompleted: '否',
        DisposeMethod: '暂存待查',
        DisposeForm: '暂存待查',
        MainHandler: '',
      }),
      true,
    )
    saveComplaint(
      makeComplaint('XS-S1', {
        Category: '问题线索',
        ReceiveTime: `${y}-01-15 09:00:00`,
        IsCompleted: '是',
        CompleteTime: `${y}-01-20 09:00:00`,
        DisposeForm: '第一种形态,第二种形态',
        DisposeMethod: '初步核实',
        ClueSource: '基层报送',
        UndertakeDept: '监督检查一部',
        MainHandler: '乙',
        Targets: [{ TargetType: '单位', OrganizationName: '测试单位', LegalPerson: '法人' }],
      }),
      true,
    )
    saveComplaint(
      makeComplaint('XS-S2', {
        Category: '问题线索',
        ReceiveTime: `${y}-02-15 09:00:00`,
        IsCompleted: '否',
        DisposeForm: '',
        DisposeMethod: '',
        ClueSource: '监督检查中发现',
        MainHandler: '甲',
      }),
      true,
    )
    const overview = overviewStats({ mode: 'year', year: y })
    expect(overview.xfTotal).toBe(2)
    expect(overview.xsTotal).toBe(2)
    expect(overview.completed).toBe(1)
    expect(overview.reportCount).toBe(3)
    expect(overview.accusationCount).toBe(1)
    expect(overview.previous).not.toBeNull()
    expect(overviewStats({ mode: 'month', year: y, month: 1 }).previous).not.toBeNull()
    expect(overviewStats({ mode: 'all' }).previous).toBeNull()
    expect(overviewStats({ mode: 'year', year: 1800 }).xsTotal).toBe(2)

    const dashboard = dashboardStats({ mode: 'year', year: y })
    expect(dashboard.statusMix).toHaveLength(4)
    expect(dashboard.handlers.length).toBeGreaterThan(0)
    expect(dashboard.heatmap).toHaveLength(12)
    expect(dashboard.matrix.sources.length).toBeGreaterThan(0)
    expect(dashboard.monthlyRate).toHaveLength(12)
    expect(dashboardStats({ mode: 'month', year: y, month: 1 }).heatmap).toHaveLength(1)
    expect(dashboardStats().heatmap).toHaveLength(12)

    expect(monthlyStats({ mode: 'year', year: y })).toHaveLength(12)
    expect(monthlyStats({ mode: 'month', year: y, month: 2 })).toHaveLength(new Date(y, 2, 0).getDate())
    expect(monthlyStats()).toHaveLength(12)
    expect(groupStats('ClueSource', { mode: 'year', year: y })[0].count).toBe(1)
    expect(groupStats('DisposeForm', { mode: 'all' }).length).toBeGreaterThan(0)
    expect(groupStats('UndertakeDept', { mode: 'all' }).length).toBeGreaterThan(0)
    expect(periodOptions().years).toContain(y)

    const report = reportStats({ mode: 'year', year: y })
    expect(report.clue.total).toBe(2)
    expect(report.letter.total).toBe(2)
    expect(report.months).toHaveLength(12)
    expect(report.days).toEqual([])
    expect(reportStats({ mode: 'month', year: y, month: 1 }).days).toHaveLength(31)
    expect(reportStats({ mode: 'all' }).months).toHaveLength(12)
    expect(report.letter.hold).toBe(1)
    expect(report.clue.idle).toBe(1)
  })

  it('writes and filters operation logs, reads facets and snapshots the database', () => {
    addLog({
      userName: 'admin',
      userRealName: '管理员',
      userRole: 'Admin',
      operationType: '登录',
      operationModule: '系统登录',
      operationContent: '管理员登录',
      targetId: '1',
      targetName: '管理员',
      ipAddress: '127.0.0.1',
    })
    addLog({
      userName: 'operator',
      userRealName: '经办人',
      userRole: 'User',
      operationType: '新增',
      operationModule: '信访管理',
      operationContent: '新增信访记录 XF-1',
      targetId: 'XF-1',
      targetName: '信访记录',
      ipAddress: '10.0.0.2',
    })
    expect(listLogs({}).total).toBe(2)
    expect(listLogs({ module: '系统登录' }).total).toBe(1)
    expect(listLogs({ type: '新增' }).total).toBe(1)
    expect(listLogs({ user: '经办' }).total).toBe(1)
    expect(listLogs({ keyword: 'XF-1' }).total).toBe(1)
    expect(listLogs({ from: '2000-01-01', to: '2999-12-31' }).total).toBe(2)
    expect(listLogs({ page: 2, pageSize: 1 }).rows).toHaveLength(1)
    expect(logsForExport({ module: '信访管理' })).toHaveLength(1)
    expect(logFacets()).toEqual({
      modules: ['信访管理', '系统登录'],
      types: ['新增', '登录'],
    })

    const snapshot = path.join(runtime.root, 'snapshot.db')
    snapshotTo(snapshot)
    expect(fs.existsSync(snapshot)).toBe(true)
    expect(getPaths().dbFile).toBe(path.join(runtime.dataDir, 'petition.db'))
    reloadDb()
    expect(listLogs({}).total).toBe(2)
  })
})

