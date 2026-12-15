import * as XLSX from 'xlsx-js-style'
import fs from 'node:fs'
import path from 'node:path'
import {
  callApi,
  chooseSelectOption,
  confirmMessageBox,
  expect,
  field,
  fillField,
  loginAdmin,
  queueOpenDialog,
  seedComplaint,
  test,
} from './fixtures'

function writeImportWorkbook(file: string): void {
  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([
    ['原始编号', '信访类别', '线索来源', '接收时间', '被反映人类型', '姓名', '反映问题摘要', '举报形式', '是否办结'],
    ['XF-IMPORT-E2E', '信访件', '基层报送', '2026-03-01 09:00:00', '个人', '导入对象', '导入问题', '实名', '否'],
  ])
  XLSX.utils.book_append_sheet(workbook, sheet, '导入数据')
  fs.writeFileSync(file, XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer)
}

test('信访列表筛选、办理、详情、导出、右键菜单和回收站', async ({
  app,
  page,
  dataDir,
  ioFile,
}) => {
  await loginAdmin(page)
  await seedComplaint(page, 'XF-A1', {
    ReceiveTime: '2026-12-10 09:30:00',
    Deadline: '2027-03-01',
  })
  await seedComplaint(page, 'XF-A2', {
    ReceiveTime: '2026-12-11 09:30:00',
    Deadline: '2027-03-01',
  })
  await seedComplaint(page, 'XF-DEL-ROW', { Deadline: '2027-03-01' })
  await seedComplaint(page, 'XF-DEL-SELECT', { Deadline: '2027-03-01' })
  await page.getByTestId('nav-complaints').click()

  await chooseSelectOption(page, 'complaints-filter-dispose-form', '第一种形态')
  await chooseSelectOption(page, 'complaints-filter-late', '超期办结')
  await fillField(page, 'complaints-filter-keyword', 'no-such-record')
  await page.getByTestId('complaints-search').click()
  await expect(page.getByTestId('complaints-empty-reset')).toBeVisible()
  await page.getByTestId('complaints-empty-reset').click()
  await fillField(page, 'complaints-filter-keyword', 'XF-A1')
  await page.getByTestId('complaints-reset').click()
  await expect(field(page, 'complaints-filter-keyword')).toHaveValue('')

  await page.getByTestId('row-handle-XF-A1').click()
  await expect(page.getByTestId('handle-save')).toBeVisible()
  await page.getByTestId('handle-cancel').click()
  await page.getByTestId('row-handle-XF-A1').click()
  await page.getByTestId('handle-save').click()
  await expect(page.getByTestId('handle-save')).toBeHidden()

  await page.getByTestId('row-detail-XF-A1').click()
  await page.getByTestId('detail-handle').click()
  await page.getByTestId('handle-cancel').click()
  await page.getByTestId('row-detail-XF-A1').click()
  const previewPromise = app.waitForEvent('window')
  await page.getByTestId('detail-print').click()
  const preview = await previewPromise
  await expect(preview.getByTestId('print-preview-print')).toBeVisible()
  await preview.close()
  await page.getByTestId('detail-edit').click()
  await expect(page.getByTestId('form-cancel')).toBeVisible()
  await page.getByTestId('form-cancel').click()

  await page.getByTestId('row-code-XF-A1').click()
  await expect(page.getByTestId('detail-print')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByTestId('row-edit-XF-A2').click()
  await expect(page.getByTestId('form-cancel')).toBeVisible()
  await page.getByTestId('form-cancel').click()

  const selectRow = page.locator('.el-table__row').filter({ hasText: 'XF-DEL-SELECT' }).first()
  await selectRow.locator('.el-checkbox').first().click()
  await page.getByTestId('complaints-selection-clear').click()
  await selectRow.locator('.el-checkbox').first().click()
  await page.getByTestId('complaints-delete-selected').click()
  await confirmMessageBox(page)
  await expect(page.getByText('XF-DEL-SELECT', { exact: true })).toBeHidden()

  await page.getByTestId('complaints-more').click()
  await page.getByTestId('complaints-command-recycle').click()
  await expect(page.getByText('XF-DEL-SELECT', { exact: true })).toBeVisible()
  const deletedSelectRow = page.locator('.el-table__row').filter({ hasText: 'XF-DEL-SELECT' }).first()
  await deletedSelectRow.locator('.el-checkbox').first().click()
  await page.getByTestId('complaints-restore-selected').click()
  await confirmMessageBox(page)
  await page.getByTestId('complaints-command-recycle').click()

  await page.getByTestId('row-delete-XF-DEL-ROW').click()
  await confirmMessageBox(page)
  await page.getByTestId('complaints-more').click()
  await page.getByTestId('complaints-command-recycle').click()
  await page.getByTestId('row-restore-XF-DEL-ROW').click()
  await page.getByTestId('complaints-command-recycle').click()

  await page.getByTestId('complaints-more').click()
  await page.getByTestId('complaints-command-template').click()
  await expect(page.locator('.el-message--success').last()).toContainText('模板已生成')

  const importFile = path.join(dataDir, 'complaints-import.xlsx')
  writeImportWorkbook(importFile)
  queueOpenDialog(ioFile, { canceled: false, filePaths: [importFile] })
  await page.getByTestId('complaints-more').click()
  await page.getByTestId('complaints-command-import').click()
  await expect(page.locator('.el-message--success').last()).toContainText('导入完成')

  const listPreviewPromise = app.waitForEvent('window')
  await page.getByTestId('complaints-more').click()
  await page.getByTestId('complaints-command-print').click()
  const listPreview = await listPreviewPromise
  await expect(listPreview.getByTestId('print-preview-print')).toBeVisible()
  await listPreview.close()

  await page.getByTestId('complaints-export').click()
  await fillField(page, 'export-column-search', '编号')
  await page.getByTestId('export-pick-all').click()
  await page.getByTestId('export-clear-columns').click()
  await page.locator('[data-testid^="export-only-"]').first().click()
  await page.locator('.el-checkbox[data-testid^="export-column-"]').nth(1).click()
  await page.getByTestId('export-submit').click()
  await expect(page.locator('.el-message--success').last()).toContainText('已导出')
  await page.getByTestId('complaints-export').click()
  await expect(page.getByTestId('export-reveal-downloads')).toBeVisible()
  await page.getByTestId('export-reveal-downloads').click()
  await page.getByTestId('export-close').click()
  await page.getByTestId('complaints-export').click()
  await page.getByTestId('export-cancel').click()
  await expect(page.getByTestId('export-submit')).toBeHidden()

  const header = page.locator('.el-table__header-wrapper th').filter({ hasText: '被反映对象' }).first()
  await header.click({ button: 'right' })
  await page.getByTestId('header-menu-export-column').click()
  await expect(page.locator('.el-message--success').last()).toContainText('已导出')
  await header.click({ button: 'right' })
  await page.getByTestId('header-menu-export-all').click()
  await expect(page.getByTestId('export-close')).toBeVisible()
  await page.getByTestId('export-close').click()

  await page.evaluate(() => {
    window.location.hash = '#/complaints?method=%E8%B0%88%E8%AF%9D%E5%87%BD%E8%AF%A2&period=2026'
  })
  await expect(page.getByTestId('complaints-drilldown-cancel')).toBeVisible()
  await page.getByTestId('complaints-drilldown-cancel').click()

  await page.evaluate(() => {
    window.location.hash = '#/complaints?code=XF-A1'
  })
  await expect(page.getByTestId('complaints-code-scope-cancel')).toBeVisible()
  await page.getByTestId('complaints-code-scope-cancel').click()
})

test('线索关联、取消关联、转线索、详情联动和批量关联', async ({ page }) => {
  await loginAdmin(page)
  await seedComplaint(page, 'XS-CLUE', {
    Category: '问题线索',
    ReceiveTime: '2026-12-10 09:00:00',
    Deadline: '2027-03-01',
  })
  for (const code of [
    'XF-LINKED',
    'XF-ASSIGN',
    'XF-OPEN',
    'XF-CONVERT',
    'XF-DETAIL-BASIC',
    'XF-DETAIL-FULL',
  ]) {
    await seedComplaint(page, code, {
      ReceiveTime: '2026-12-10 09:30:00',
      Deadline: '2027-03-01',
    })
  }
  await callApi(page, 'complaints.assign', { codes: ['XF-LINKED'], clueCode: 'XS-CLUE' })
  await page.getByTestId('nav-complaints').click()

  await page.getByTestId('row-parent-clue-XF-LINKED').click()
  await page.getByTestId('linked-related-view-XF-LINKED').click()
  await page.getByTestId('linked-parent-clue').click()
  await page.keyboard.press('Escape')

  await page.getByTestId('row-detail-XF-LINKED').click()
  await page.getByTestId('detail-linked-clue').click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.getByTestId('nav-clues').click()
  await page.getByTestId('row-detail-XS-CLUE').click()
  await page.getByTestId('detail-related-view-XF-LINKED').click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.getByTestId('nav-complaints').click()

  await page.getByTestId('row-assign-XF-OPEN').click()
  await page.getByTestId('assign-cancel').click()
  await page.getByTestId('row-assign-XF-ASSIGN').click()
  await chooseSelectOption(page, 'assign-clue-select', /XS-CLUE/)
  await page.getByTestId('assign-confirm').click()
  await page.getByTestId('row-assign-XF-ASSIGN').click()
  await page.getByTestId('assign-detach').click()

  await page.getByTestId('row-unlink-XF-LINKED').click()
  await confirmMessageBox(page)
  await callApi(page, 'complaints.assign', { codes: ['XF-LINKED'], clueCode: 'XS-CLUE' })

  await page.getByTestId('row-convert-XF-CONVERT').click()
  await confirmMessageBox(page)
  await page.evaluate(() => {
    window.location.hash = '#/complaints?parent=any'
  })
  await page.getByTestId('convert-row-focus-clue-XF-CONVERT').click()
  await expect(page.getByTestId('complaints-code-scope-cancel')).toBeVisible()
  await page.getByTestId('complaints-code-scope-cancel').click()
  await page.evaluate(() => {
    window.location.hash = '#/complaints?parent=any'
  })
  await page.getByTestId('convert-row-cancel-XF-CONVERT').click()
  await confirmMessageBox(page)
  await expect(page.getByText('XF-CONVERT', { exact: true })).toBeHidden()

  await page.evaluate(() => {
    window.location.hash = '#/complaints'
  })
  await page.getByTestId('row-detail-XF-DETAIL-BASIC').click()
  await page.getByTestId('detail-convert-basic').click()
  await confirmMessageBox(page)
  await expect(page.locator('.el-message--success').last()).toContainText('已生成线索')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  await page.getByTestId('row-detail-XF-DETAIL-FULL').click()
  await page.getByTestId('detail-convert-full').click()
  await confirmMessageBox(page)
  await expect(page.locator('.el-message--success').last()).toContainText('已生成线索')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  await page.evaluate(() => {
    window.location.hash = '#/clues'
  })
  await page.getByTestId('row-letters-XS-CLUE').click()
  await expect(page.getByTestId('complaints-clue-scope-cancel')).toBeVisible()
  await page.getByTestId('complaints-clue-scope-cancel').click()
})
