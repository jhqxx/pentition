import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx-js-style'
import {
  buildComplaintWorkbook,
  buildImportTemplate,
  buildLogWorkbook,
  buildStatsWorkbook,
  complaintExportPreview,
  parseComplaintWorkbook,
} from '../../src/main/excel'
import { complaintPrintHtml, listPrintHtml } from '../../src/main/print'
import { projectColumns } from '../../src/main/exportColumns'
import { addLog, saveComplaint } from '../../src/main/db'
import { makeComplaint, setupRuntime, type UnitRuntime } from './helpers/runtime'

let runtime: UnitRuntime

beforeEach(() => {
  runtime = setupRuntime()
})

afterEach(() => {
  runtime.cleanup()
})

function workbookFrom(rows: unknown[][]): Buffer {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), '数据')
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer
}

describe('Excel import and export', () => {
  it('projects selected columns in canonical order and keeps rows when nothing matches', () => {
    const rows = [{ 姓名: '张三', 原始编号: 'XF-1', 备注: undefined }]
    expect(projectColumns(rows)).toBe(rows)
    expect(projectColumns(rows, [])).toBe(rows)
    expect(projectColumns(rows, ['不存在的列'])).toBe(rows)
    expect(projectColumns(rows, ['备注', '姓名', '未知列'])).toEqual([
      { 姓名: '张三', 备注: '' },
    ])
  })

  it('builds and parses the import template with normalized dictionary values', () => {
    const parsed = parseComplaintWorkbook(buildImportTemplate())
    expect(parsed).toHaveLength(2)
    expect(parsed[0]).toMatchObject({
      line: 2,
      row: {
        Category: '问题线索',
        TargetType: '个人',
        TargetName: '张某某',
        ReportForm: '实名',
        DisposeForm: '第一种形态',
      },
    })
    expect(parsed[1].row).toMatchObject({
      Category: '信访件',
      TargetType: '单位',
      OrganizationName: '某某建设集团有限公司',
      ReportForm: '匿名',
    })
  })

  it('rejects empty workbooks and workbooks with an incompatible header', () => {
    expect(() => parseComplaintWorkbook(workbookFrom([]))).toThrow('没有数据行')
    expect(() =>
      parseComplaintWorkbook(workbookFrom([['完全无关', '第二列', '第三列'], ['a', 'b', 'c']])),
    ).toThrow('表头不匹配')
  })

  it('exports selected columns and previews without leaking unrelated data', () => {
    saveComplaint(
      makeComplaint('XF-EXPORT', {
        ProblemSummary: '导出问题摘要',
        Targets: [{ TargetType: '个人', TargetName: '导出对象', IdCard: '110101199001011234' }],
      }),
      true,
    )
    saveComplaint(makeComplaint('XF-OTHER', { ProblemSummary: '不应出现' }), true)

    const preview = complaintExportPreview(['XF-EXPORT'])
    expect(preview.total).toBe(1)
    expect(preview.rows[0]['原始编号']).toBe('XF-EXPORT')
    expect(preview.rows[0]['姓名']).toBe('导出对象')
    expect(JSON.stringify(preview)).not.toContain('不应出现')

    const buffer = buildComplaintWorkbook(['XF-EXPORT'], undefined, undefined, ['原始编号', '姓名'])
    const workbook = XLSX.read(buffer, { type: 'buffer' })
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets['登记表'], { header: 1 })
    expect(matrix[1]).toEqual(['原始编号', '姓名'])
    expect(matrix[2]).toEqual(['XF-EXPORT', '导出对象'])
    expect(matrix[0][0]).toContain('信访件、问题线索登记表')
  })

  it('builds log and statistics workbooks with all expected sheets', () => {
    addLog({
      userName: 'admin',
      userRealName: '管理员',
      userRole: 'Admin',
      operationType: '登录',
      operationModule: '系统登录',
      operationContent: '管理员登录',
      ipAddress: '127.0.0.1',
    })
    const logBook = XLSX.read(buildLogWorkbook({ module: '系统登录' }), { type: 'buffer' })
    const logRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(logBook.Sheets['操作日志'])
    expect(logRows).toHaveLength(1)
    expect(logRows[0]['操作模块']).toBe('系统登录')

    const statsBook = XLSX.read(buildStatsWorkbook(), { type: 'buffer' })
    expect(statsBook.SheetNames).toEqual(['总体统计', '月度趋势', '线索来源', '处置形态', '承办部室'])
  })
})

describe('print documents', () => {
  it('renders a printable complaint and escapes untrusted content', () => {
    saveComplaint(
      makeComplaint('XF-PRINT', {
        ProblemSummary: '<b>x</b>',
        Targets: [{ TargetType: '单位', OrganizationName: '测试<单位>' }],
      }),
      true,
    )
    const html = complaintPrintHtml('XF-PRINT')
    expect(html).toContain('信访（问题线索）登记表')
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;')
    expect(html).not.toContain('<b>x</b>')
    expect(html).toContain('data-testid="print-preview-print"')
    expect(html).toContain('data-testid="print-preview-close"')
    expect(() => complaintPrintHtml('NOT-FOUND')).toThrow('未找到编号')
  })

  it('renders a filtered list and an empty-state message', () => {
    saveComplaint(makeComplaint('XF-LIST', { TargetName: '台账<&>' }), true)
    const html = listPrintHtml({ category: '1' })
    expect(html).toContain('XF-LIST')
    expect(html).toContain('台账&lt;&amp;&gt;')
    expect(html).toContain('年信访件、问题线索登记表')

    const empty = listPrintHtml({ keyword: '不存在-xyz' })
    expect(empty).toContain('没有符合条件的记录')
  })
})
