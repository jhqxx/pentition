import {
  chooseSelectOption,
  expect,
  loginAdmin,
  seedComplaint,
  test,
} from './fixtures'

test('首页统计、范围切换、报表下钻和刷新', async ({ page }) => {
  await loginAdmin(page)
  await seedComplaint(page, 'XF-HOME-1', {
    ReceiveTime: '2026-03-10 09:30:00',
    DisposeMethod: '谈话函询',
    DisposeForm: '第一种形态',
  })
  await seedComplaint(page, 'XF-HOME-2', {
    ReceiveTime: '2026-04-11 10:30:00',
    DisposeMethod: '初步核实',
    DisposeForm: '第二种形态',
    IsCompleted: '是',
    CompleteTime: '2026-05-01 10:00:00',
  })
  await seedComplaint(page, 'XS-HOME-1', {
    Category: '问题线索',
    ReceiveTime: '2026-03-12 09:00:00',
    DisposeMethod: '谈话函询',
    DisposeForm: '第一种形态',
  })
  await page.getByTestId('nav-home').click()
  await page.getByTestId('home-refresh').click()

  await page.getByTestId('home-tab-clue').click()
  await expect(page.getByTestId('home-method-谈话函询')).toBeVisible()
  await page.getByTestId('home-tab-letter').click()
  await expect(page.getByTestId('home-method-谈话函询')).toBeVisible()

  await page.getByTestId('home-method-谈话函询').click()
  await expect(page).toHaveURL(/#\/complaints/)
  await page.getByTestId('nav-home').click()

  for (const state of ['doing', 'hold', 'idle', 'done']) {
    await page.getByTestId(`home-state-${state}`).click()
    await expect(page).toHaveURL(/#\/(complaints|clues)/)
    await page.getByTestId('nav-home').click()
  }

  await page.getByTestId('home-tab-letter').click()
  await page.getByTestId('home-form-第一种形态').click()
  await expect(page).toHaveURL(/#\/complaints/)
  await page.getByTestId('nav-home').click()

  await page.getByText('月报', { exact: true }).click()
  await chooseSelectOption(page, 'home-month-select', /3 月/)
  await chooseSelectOption(page, 'home-year-select', /2026 年/)
  await page.getByTestId('home-report-mode').getByText('年报', { exact: true }).click()
  await page.getByTestId('home-refresh').click()
  await expect(page.getByTestId('home-refresh')).toBeVisible()
})
