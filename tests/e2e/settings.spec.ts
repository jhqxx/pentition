import fs from 'node:fs'
import path from 'node:path'
import {
  clickField,
  expect,
  fillField,
  loginAdmin,
  outputDirectory,
  queueOpenDialog,
  test,
} from './fixtures'

test('系统设置、目录选择、备份与恢复', async ({ page, dataDir, ioFile }) => {
  await loginAdmin(page)
  await page.getByTestId('layout-settings').click()

  const picked = ['db', 'attachments', 'import', 'export'].map((name) =>
    outputDirectory(dataDir, `pick-${name}`),
  )
  queueOpenDialog(
    ioFile,
    ...picked.map((dir) => ({ canceled: false, filePaths: [dir] })),
  )
  await page.getByTestId('settings-pick-db').click()
  await page.getByTestId('settings-pick-attachments').click()
  await page.getByTestId('settings-pick-import').click()
  await page.getByTestId('settings-pick-export').click()

  for (const id of [
    'settings-db-path',
    'settings-attachments-path',
    'settings-import-path',
    'settings-export-path',
  ]) {
    await clickField(page, id)
  }
  await page.getByTestId('settings-copy-data').click()

  await page.getByTestId('settings-reveal-db').click()
  await page.getByTestId('settings-reveal-attachments').click()
  await page.getByTestId('settings-reveal-import').click()
  await page.getByTestId('settings-reveal-export').click()
  await page.getByTestId('settings-reset-defaults').click()

  await fillField(page, 'settings-letter-days', '90')
  await fillField(page, 'settings-clue-days', '90')
  await fillField(page, 'settings-soon-days', '20')
  await fillField(page, 'settings-dispose-days', '180')
  await page.getByTestId('settings-allow-unlink').click()
  await page.getByTestId('settings-allow-unlink').click()
  await page.getByTestId('settings-save').click()
  await expect(page.locator('.el-message--success').last()).toBeVisible()

  const backupParent = outputDirectory(dataDir, 'backup-parent')
  queueOpenDialog(ioFile, { canceled: false, filePaths: [backupParent] })
  await page.getByTestId('settings-backup').click()
  await expect(page.locator('.el-message--success').last()).toContainText('已备份')
  const backupDir = fs
    .readdirSync(backupParent, { withFileTypes: true })
    .find((entry) => entry.isDirectory() && entry.name.startsWith('petition-backup-'))
  expect(backupDir).toBeTruthy()
  const backupPath = path.join(backupParent, backupDir!.name)

  queueOpenDialog(ioFile, { canceled: false, filePaths: [backupPath] })
  await page.getByTestId('settings-restore').click()
  await page.locator('.el-message-box__btns .el-button--primary').click()
  await expect(page.locator('.el-message--success').last()).toContainText('恢复完成')
})
