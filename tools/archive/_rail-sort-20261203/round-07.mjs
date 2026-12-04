// 第 7 轮:后端已恢复 —— 硬刷新让 app 从 localStorage 重新水合会话,再进采购入库单
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
await page.goto('http://localhost:5173/#/dashboard', { timeout: 60000 });
await page.reload({ timeout: 60000 });
await page.waitForTimeout(4000);
let st = await page.evaluate(() => ({ url: location.href, token: !!localStorage.getItem('mes_token') }));
console.log('after reload:', JSON.stringify(st));
if (st.url.includes('/login')) {
  // 再刷一次(第一次刷新可能仍撞上旧状态)
  await page.reload({ timeout: 60000 });
  await page.waitForTimeout(4000);
  st = await page.evaluate(() => ({ url: location.href }));
  console.log('after reload#2:', JSON.stringify(st));
}
await page.goto('http://localhost:5173/#/panelx/list/PURCHASE_IN', { timeout: 60000 });
await page.reload({ timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 40000 }).catch(() => console.log('rail still missing'));
await page.waitForTimeout(1500);
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  hasRail: !!document.querySelector('.doc-select-rail'),
  sortVisible: !!document.querySelector('.dsr-sort'),
  sortText: document.querySelector('.dsr-sort')?.innerText.replace(/\s+/g, ' ').trim() || '',
})), null, 2));
