import type { Page } from '@playwright/test'

export async function setHomeAdvice(page: Page, enabled: boolean) {
  await page.getByRole('link', { name: '设置' }).click()
  await page.getByLabel('在首页显示活动推荐').setChecked(enabled)
  await page.getByText('返回今天').click()
}
