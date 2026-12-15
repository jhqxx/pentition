import fs from 'node:fs'
import path from 'node:path'
import {
  chooseFirstSelectOption,
  chooseSelectOption,
  expect,
  field,
  fillField,
  fillDatePicker,
  loginAdmin,
  outputDirectory,
  queueOpenDialog,
  test,
} from './fixtures'

test('信访表单全部字段、多人对象、附件和取消', async ({ page, dataDir, ioFile }) => {
  await loginAdmin(page)
  await page.getByTestId('nav-complaints').click()
  await page.getByTestId('complaints-new').click()
  await expect(field(page, 'form-receive-time')).not.toHaveValue('')
  await expect(page.getByTestId('form-save')).toBeEnabled()

  const sections = page.locator('[data-testid^="form-section-"]')
  const sectionCount = await sections.count()
  for (let index = 0; index < sectionCount; index += 1) {
    await page.getByTestId(`form-section-${index}`).click()
  }

  await fillDatePicker(page, 'form-receive-time', '2026-03-10 09:30:00')
  await page.getByTestId('form-parent-code').click()
  await page.keyboard.press('Escape')

  await chooseSelectOption(page, 'form-target-type-0', '个人')
  await fillField(page, 'form-target-name-0', '张三')
  await fillField(page, 'form-target-idcard-0', '110101199001011234')
  await chooseSelectOption(page, 'form-target-gender-0', '男')
  await fillDatePicker(page, 'form-target-birth-0', '1990-01-01')
  await chooseSelectOption(page, 'form-target-rank-0', '单位中层正职')
  await chooseSelectOption(page, 'form-target-political-0', '中共党员')
  await fillField(page, 'form-target-workunit-0', '测试单位')
  await fillField(page, 'form-target-post-0', '科长')
  await fillField(page, 'form-target-contact-0', '13800000000')
  await fillField(page, 'form-target-address-person-0', '测试地址')
  await fillField(page, 'form-target-experience-0', '2010-2020 测试经历')

  await page.getByTestId('form-add-target').click()
  await page.getByTestId('form-add-target').click()
  await page.getByTestId('form-remove-target-2').click()
  await chooseSelectOption(page, 'form-target-type-1', '单位')
  await fillField(page, 'form-target-org-1', '测试有限公司')
  await fillField(page, 'form-target-legal-1', '李四')
  await fillField(page, 'form-target-phone-1', '0518-88888888')
  await fillField(page, 'form-target-address-1', '测试单位地址')

  await chooseSelectOption(page, 'form-report-form', '实名')
  await fillField(page, 'form-problem-type', '违反廉洁纪律')
  await fillField(page, 'form-report-name', '举报人')
  await fillField(page, 'form-report-phone', '13900000000')
  await fillField(page, 'form-problem-summary', '自动化测试反映问题')

  await page.getByTestId('form-assign-depts').click()
  await chooseFirstSelectOption(page, 'form-assign-depts')
  await page.keyboard.press('Escape')
  await page.getByTestId('form-undertake-depts').click()
  await chooseFirstSelectOption(page, 'form-undertake-depts')
  await page.keyboard.press('Escape')

  await fillDatePicker(page, 'form-dispose-time', '2026-03-11 09:00:00')
  await fillDatePicker(page, 'form-deadline', '2026-05-10')
  await chooseSelectOption(page, 'form-dispose-method', '谈话函询')
  await chooseSelectOption(page, 'form-dispose-status', '谈话函询')
  await fillField(page, 'form-dispose-progress', '处置进度说明')
  await fillField(page, 'form-handle-status', '办理情况说明')
  await page.getByTestId('form-dispose-forms').click()
  await chooseFirstSelectOption(page, 'form-dispose-forms')
  await page.keyboard.press('Escape')
  await chooseSelectOption(page, 'form-dispose-result', '给予谈话提醒后了结')
  await chooseSelectOption(page, 'form-is-completed', '否')
  await fillDatePicker(page, 'form-complete-time', '2026-04-01 10:00:00')
  await fillField(page, 'form-main-handler', '王主办')
  await fillField(page, 'form-assistant-handler', '赵协办')
  await fillField(page, 'form-audit-handler', '钱审核')

  await page.getByTestId('form-save').click()
  await expect(page).toHaveURL(/#\/complaints/)
  const editButton = page.locator('[data-testid^="row-edit-XF"]:visible').first()
  await expect(editButton).toBeVisible()
  const editId = await editButton.getAttribute('data-testid')
  const code = String(editId).replace('row-edit-', '')
  await editButton.click()

  await fillField(page, 'form-overdue-reason', '测试超期原因')
  const attachmentFile = path.join(dataDir, 'attachment-e2e.txt')
  fs.writeFileSync(attachmentFile, 'e2e attachment')
  queueOpenDialog(ioFile, { canceled: false, filePaths: [attachmentFile] })
  await page.getByTestId('form-upload').click()
  const attachmentRow = page.locator('.el-table__row').filter({ hasText: 'attachment-e2e.txt' }).first()
  await expect(attachmentRow).toBeVisible()
  await attachmentRow.locator('.el-checkbox').first().click()

  const downloadDir = outputDirectory(dataDir, 'attachment-download')
  queueOpenDialog(ioFile, { canceled: false, filePaths: [downloadDir] })
  await page.getByTestId('form-download-attachments').click()
  await expect(page.locator('.el-message--success').last()).toContainText('已导出')
  await page.getByTestId('form-delete-attachments').click()
  await page.locator('.el-message-box__btns .el-button--primary').click()
  await expect(attachmentRow).toBeHidden()

  await page.getByTestId('form-save').click()
  await expect(page).toHaveURL(/#\/complaints/)
  await expect(page.getByTestId(`row-edit-${code}`)).toBeVisible()
  await page.getByTestId(`row-edit-${code}`).click()
  await page.getByTestId('form-cancel').click()
  await expect(page).toHaveURL(/#\/complaints/)
})
