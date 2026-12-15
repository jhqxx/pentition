import {
  TEST_ADMIN_PASSWORD,
  expect,
  fillField,
  installRecorder,
  loginAdmin,
  queueMessageBox,
  test,
} from './fixtures'

test('登录、窗口控制、导航、个人资料和强制改密全链路', async ({
  app,
  page,
  ioFile,
}) => {
  await expect(page.getByTestId('login-submit')).toBeVisible()

  await page.getByTestId('window-maximize').click()
  await page.getByTestId('window-maximize').click()
  await page.getByTestId('window-minimize').click()
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.restore()
  })
  queueMessageBox(ioFile, 2)
  await page.getByTestId('window-close').click()
  await expect(page.getByTestId('login-submit')).toBeVisible()

  await page.getByTestId('login-remember').click()
  await loginAdmin(page)

  const layoutToggle = page.getByTestId('layout-toggle')
  if (!(await layoutToggle.isVisible())) {
    await page.locator('.sidebar').hover()
    await expect(layoutToggle).toBeVisible()
    await layoutToggle.click()
  }
  await layoutToggle.click()
  await expect(layoutToggle).toBeHidden()
  await page.locator('.sidebar').hover()
  await expect(layoutToggle).toBeVisible()
  await layoutToggle.click()

  const navIds = [
    'home',
    'complaints',
    'converted',
    'clues',
    'open',
    'done',
    'dicts',
    'users',
    'logs',
  ]
  for (const id of navIds) {
    const link = page.getByTestId(`nav-${id}`)
    await link.click()
    await expect(link).toHaveAttribute('aria-current', 'page')
  }

  await page.getByTestId('nav-home').click()
  await page.getByTestId('layout-profile').click()
  await fillField(page, 'layout-profile-name', 'E2E 管理员')
  await fillField(page, 'layout-profile-department', '自动化测试部')
  await fillField(page, 'layout-profile-email', 'e2e@example.test')
  await fillField(page, 'layout-profile-phone', '13800000000')
  await page.getByTestId('layout-profile-save').click()
  await expect(page.locator('.el-message--success').last()).toBeVisible()

  await fillField(page, 'layout-password-old', TEST_ADMIN_PASSWORD)
  await fillField(page, 'layout-password-new', TEST_ADMIN_PASSWORD)
  await fillField(page, 'layout-password-confirm', TEST_ADMIN_PASSWORD)
  await page.getByTestId('layout-save-password').click()
  await expect(page.locator('.el-message--success').last()).toBeVisible()
  await page.getByTestId('layout-profile-close').click()

  await page.getByTestId('layout-settings').click()
  await expect(page.getByTestId('settings-save')).toBeVisible()
  await page.getByTestId('nav-home').click()

  await page.getByTestId('layout-logout').click()
  await page.locator('.el-message-box__btns .el-button--primary').click()
  await expect(page.getByTestId('login-submit')).toBeVisible()
  await loginAdmin(page)

  await page.evaluate(() => sessionStorage.setItem('pwd-default-hint', '1'))
  await page.reload()
  await page.waitForLoadState('domcontentloaded')
  await installRecorder(page)
  await expect(page.getByTestId('layout-force-password-later')).toBeVisible()
  await page.getByTestId('layout-force-password-later').click()
  await expect(page.getByTestId('layout-force-password-later')).toBeHidden()

  await page.evaluate(() => sessionStorage.setItem('pwd-default-hint', '1'))
  await page.reload()
  await page.waitForLoadState('domcontentloaded')
  await installRecorder(page)
  const changedPassword = ['E2e', 'Admin', 'Changed', '2026!'].join('')
  await fillField(page, 'layout-force-password-old', TEST_ADMIN_PASSWORD)
  await fillField(page, 'layout-force-password-new', changedPassword)
  await fillField(page, 'layout-force-password-confirm', changedPassword)
  await page.getByTestId('layout-force-password-save').click()
  await expect(page.getByTestId('layout-force-password-save')).toBeHidden()
})
