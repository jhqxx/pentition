import { chooseSelectOption, expect, fillField, loginAdmin, test } from './fixtures'

test('基础字典分类、树形字典项和系统保护', async ({ page }) => {
  await loginAdmin(page)
  await page.getByTestId('nav-dicts').click()

  await page.getByTestId('dict-new-class').click()
  await fillField(page, 'dict-class-name', 'E2E 测试分类')
  await fillField(page, 'dict-class-desc', '将被取消')
  await page.getByTestId('dict-class-cancel').click()

  await page.getByTestId('dict-new-class').click()
  await fillField(page, 'dict-class-name', 'E2E 测试分类')
  await fillField(page, 'dict-class-desc', '自动化测试字典')
  await page.getByTestId('dict-class-save').click()
  await expect(
    page.locator('.class-item').filter({ hasText: 'E2E 测试分类' }),
  ).toBeVisible()

  await fillField(page, 'dict-class-search', 'E2E')
  await expect(page.locator('.class-item').filter({ hasText: 'E2E 测试分类' })).toBeVisible()
  await fillField(page, 'dict-class-search', '')

  const classRow = page.locator('.class-item').filter({ hasText: 'E2E 测试分类' })
  await classRow.click()
  await classRow.hover()
  await classRow.locator('[data-testid^="dict-class-edit-"]').click()
  await fillField(page, 'dict-class-desc', '自动化测试字典（已编辑）')
  await page.getByTestId('dict-class-save').click()

  await page.getByTestId('dict-new-item').click()
  await page.getByTestId('dict-item-parent').click()
  await page.keyboard.press('Escape')
  await fillField(page, 'dict-item-key', 'E2E_ROOT')
  await fillField(page, 'dict-item-value', '根项')
  await fillField(page, 'dict-item-sort', '1')
  await fillField(page, 'dict-item-desc', '待取消')
  await page.getByTestId('dict-item-cancel').click()

  await page.getByTestId('dict-new-item').click()
  await page.getByTestId('dict-item-parent').click()
  await page.keyboard.press('Escape')
  await fillField(page, 'dict-item-key', 'E2E_ROOT')
  await fillField(page, 'dict-item-value', '根项')
  await fillField(page, 'dict-item-sort', '1')
  await fillField(page, 'dict-item-desc', '根项说明')
  await page.getByTestId('dict-item-save').click()

  const rootRow = page.locator('.el-table__row').filter({ hasText: '根项' }).first()
  await rootRow.locator('[data-testid^="dict-add-child-"]').click()
  await chooseSelectOption(page, 'dict-item-parent', /根项/)
  await fillField(page, 'dict-item-key', 'E2E_CHILD')
  await fillField(page, 'dict-item-value', '子项')
  await fillField(page, 'dict-item-sort', '2')
  await fillField(page, 'dict-item-desc', '子项说明')
  await page.getByTestId('dict-item-save').click()
  await expect(page.getByText('子项', { exact: true })).toBeVisible()

  await page.getByTestId('dict-toggle-expand').click()
  await page.getByTestId('dict-toggle-expand').click()
  await fillField(page, 'dict-item-search', 'E2E_CHILD')
  await expect(page.getByText('子项', { exact: true })).toBeVisible()
  await fillField(page, 'dict-item-search', '')

  const childRow = page.locator('.el-table__row').filter({ hasText: '子项' }).first()
  await childRow.locator('[data-testid^="dict-item-edit-"]').click()
  await fillField(page, 'dict-item-value', '子项已编辑')
  await fillField(page, 'dict-item-desc', '已修改')
  await page.getByTestId('dict-item-save').click()
  await expect(page.getByText('子项已编辑', { exact: true })).toBeVisible()

  const editedChildRow = page.locator('.el-table__row').filter({ hasText: '子项已编辑' }).first()
  await editedChildRow.locator('[data-testid^="dict-item-delete-"]').click()
  await page.locator('.el-message-box__btns .el-button--primary').click()
  await expect(page.getByText('子项已编辑', { exact: true })).toBeHidden()

  await classRow.hover()
  await classRow.locator('[data-testid^="dict-class-delete-"]').click()
  await page.locator('.el-message-box__btns .el-button--primary').click()
  await expect(
    page.locator('.class-item').filter({ hasText: 'E2E 测试分类' }),
  ).toBeHidden()
})
