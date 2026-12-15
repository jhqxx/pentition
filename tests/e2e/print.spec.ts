import {
  expect,
  installRecorder,
  loginAdmin,
  mergeClickHits,
  seedComplaint,
  test,
} from './fixtures'

test('打印预览窗口中的打印和关闭按钮', async ({ app, page }) => {
  await loginAdmin(page)
  await seedComplaint(page, 'XF-PRINT-E2E')
  await page.getByTestId('nav-complaints').click()
  await page.getByTestId('row-detail-XF-PRINT-E2E').click()

  const windowPromise = app.waitForEvent('window')
  await page.getByTestId('detail-print').click()
  const preview = await windowPromise
  await expect(preview.getByTestId('print-preview-print')).toBeVisible()
  const previewClicks = new Set<string>()
  await preview.exposeFunction('__petitionRecordClick', (id: string) => {
    previewClicks.add(id)
  })
  await installRecorder(preview)

  await preview.getByTestId('print-preview-print').click()
  await expect(preview.locator('html')).toHaveAttribute('data-petition-print', '1')
  await preview.getByTestId('print-preview-close').click()
  await expect.poll(() => preview.isClosed()).toBe(true)
  await mergeClickHits(previewClicks)
})
