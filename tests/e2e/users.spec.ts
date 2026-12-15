import {
  TEST_USER_PASSWORD,
  chooseSelectOption,
  expect,
  fillField,
  loginAdmin,
  test,
} from './fixtures'

test('用户筛选、新增、编辑、重置密码、删除和恢复', async ({ page }) => {
  await loginAdmin(page)
  await page.getByTestId('nav-users').click()

  await fillField(page, 'users-filter-keyword', 'no-such-user')
  await expect(page.getByTestId('users-empty-reset')).toBeVisible()
  await page.getByTestId('users-empty-reset').click()
  await chooseSelectOption(page, 'users-filter-role', '普通用户')
  await chooseSelectOption(page, 'users-filter-state', '启用')
  await page.getByTestId('users-reset').click()

  await page.getByTestId('users-create').click()
  await fillField(page, 'users-form-username', 'e2e-user')
  await fillField(page, 'users-form-password', TEST_USER_PASSWORD)
  await fillField(page, 'users-form-realname', 'E2E 用户')
  await chooseSelectOption(page, 'users-form-role', '普通用户')
  await fillField(page, 'users-form-department', '测试部门')
  await fillField(page, 'users-form-email', 'user@example.test')
  await fillField(page, 'users-form-phone', '13900000000')
  await page.getByTestId('users-form-active').click()
  await page.getByTestId('users-form-active').click()
  await page.getByTestId('users-dialog-cancel').click()

  await page.getByTestId('users-create').click()
  await fillField(page, 'users-form-username', 'e2e-user')
  await fillField(page, 'users-form-password', TEST_USER_PASSWORD)
  await fillField(page, 'users-form-realname', 'E2E 用户')
  await chooseSelectOption(page, 'users-form-role', '普通用户')
  await fillField(page, 'users-form-department', '测试部门')
  await fillField(page, 'users-form-email', 'user@example.test')
  await fillField(page, 'users-form-phone', '13900000000')
  await page.getByTestId('users-dialog-save').click()
  await expect(page.getByText('e2e-user', { exact: true })).toBeVisible()

  const userRow = page.locator('.el-table__row').filter({ hasText: 'e2e-user' }).first()
  await userRow.locator('[data-testid^="users-edit-"]').click()
  await fillField(page, 'users-form-realname', 'E2E 用户已编辑')
  await page.getByTestId('users-dialog-save').click()
  await expect(page.getByText('E2E 用户已编辑', { exact: true })).toBeVisible()

  await userRow.locator('[data-testid^="users-reset-password-"]').click()
  await fillField(page, 'users-new-password', TEST_USER_PASSWORD)
  await page.getByTestId('users-password-cancel').click()
  await userRow.locator('[data-testid^="users-reset-password-"]').click()
  await fillField(page, 'users-new-password', TEST_USER_PASSWORD)
  await page.getByTestId('users-password-save').click()
  await expect(page.getByTestId('users-new-password')).toBeHidden()

  await userRow.locator('[data-testid^="users-delete-"]').click()
  await page.locator('.el-message-box__btns .el-button--primary').click()
  await expect(page.getByText('e2e-user', { exact: true })).toBeHidden()

  await page.getByTestId('users-toggle-recycle').click()
  const deletedRow = page.locator('.el-table__row').filter({ hasText: 'e2e-user' }).first()
  await expect(deletedRow).toBeVisible()
  await deletedRow.locator('[data-testid^="users-restore-"]').click()
  await expect(page.getByText('e2e-user', { exact: true })).toBeHidden()
  await page.getByTestId('users-toggle-recycle').click()
  await expect(page.getByText('e2e-user', { exact: true })).toBeVisible()
})
