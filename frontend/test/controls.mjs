export async function choose(page, name, label) {
  const field = page.getByRole('combobox', { name, exact: true }).first()
  await field.click()
  const choice = page.getByRole('option', { name: label, exact: typeof label === 'string' })
  await choice.first().click()
  await page.getByRole('listbox').waitFor({ state: 'hidden' })
}
export async function accept(page) {
  await page.locator('[data-confirm]').click()
  await page.locator('[data-confirm]').waitFor({ state: 'detached' })
}
