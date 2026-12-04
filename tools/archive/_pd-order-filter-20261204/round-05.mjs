// 第 5 轮:等页面完全加载后再看工具栏(上一轮可能抢跑)
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 });
await page.reload({ timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 45000 });
await page.waitForTimeout(6000);
const out = await page.evaluate(() => ({
  buttons: [...new Set([...document.querySelectorAll('button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean))],
  hasMerge: document.body.innerText.includes('合单生单'),
  hasShengdan: document.body.innerText.includes('生单'),
}));
console.log(JSON.stringify(out, null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/pu-toolbar.png' });
