import { chooseSelectOption, expect, loginAdmin, test } from './fixtures'

test('操作日志筛选、空状态、查询、导出和重置', async ({ page }) => {
  await loginAdmin(page)
  await page.getByTestId('nav-logs').click()

  await page.getByPlaceholder('操作人').fill('no-such-user')
  await page.getByTestId('logs-search').click()
  await expect(page.getByTestId('logs-empty-reset')).toBeVisible()
  await page.getByTestId('logs-empty-reset').click()

  await chooseSelectOption(page, 'logs-filter-module', '系统登录')
  await chooseSelectOption(page, 'logs-filter-type', /^登录$/)
  const startDate = page.getByPlaceholder('开始日期')
  const endDate = page.getByPlaceholder('结束日期')
  await startDate.fill('2026-01-01')
  await endDate.fill('2026-12-31')
  await endDate.press('Enter')
  await page.getByPlaceholder('操作人').fill('管理员')
  await page.getByPlaceholder('内容 / 对象').fill('登录')
  await page.getByTestId('logs-search').click()
  await page.getByTestId('logs-export').click()
  await expect(page.locator('.el-message--success').last()).toBeVisible()
  await page.getByTestId('logs-reset').click()
  await expect(page.getByTestId('logs-search')).toBeVisible()
})
