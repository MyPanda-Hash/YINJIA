const task = await taskSpace("prodinfo-layout-20261210");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8090/#/panelx/list/RD_PROD_INFO", { timeout: 30000 });
await page.waitForTimeout(4000);
const info = await page.evaluate(() => ({
  hash: location.hash,
  login: !!document.querySelector('input[placeholder*="账号"]'),
  rows: [...document.querySelectorAll('td.rs-label')].slice(0, 12).map((td) => (td.textContent || '').trim())
}));
console.log(JSON.stringify(info, null, 2));
try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
  await page.waitForTimeout(400);
} catch (e) { console.log('restore skip: ' + e.message); }
console.log(await page.screenshot({ path: 'C:/Users/vigna/ego/prodinfo-layout-20261210/round-01.png' }));
