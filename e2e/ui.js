export async function clickFromMenu(page, menuBtn, item) {
  const target = page.locator(item);
  if (!(await target.isVisible())) await page.click(menuBtn);
  await target.click();
}

export async function openExportMenu(page) {
  if (!(await page.locator("#export-menu").isVisible())) await page.click("#export-btn");
}

export async function openFileMenu(page) {
  if (!(await page.locator("#file-menu").isVisible())) await page.click("#file-btn");
}
