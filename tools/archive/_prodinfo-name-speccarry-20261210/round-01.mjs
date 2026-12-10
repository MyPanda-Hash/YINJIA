const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = task.page("p1");
await page.goto("http://localhost:5173/#/panelx/list/RD_PROD_INFO", { timeout: 30000 });
await page.waitForTimeout(3500);
const info = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  login: !!document.querySelector('input[placeholder*="账号"]'),
  body: document.body.innerText.slice(0, 300)
}));
console.log(JSON.stringify(info, null, 2));
try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
  await page.waitForTimeout(400);
} catch (e) { console.log('restore skip: ' + e.message); }
console.log(await page.screenshot({ path: 'C:/Users/vigna/ego/prodinfo-name-spec-carry-20261210/round-01.png' }));
