// 第 4 轮:排查左栏没出来的原因(控制台报错 / 页面文案)
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
const errs = [];
page.events?.on?.('console', (e) => { if (e.type === 'error' || e.type === 'warning') errs.push(String(e.text).slice(0, 400)) });
await page.goto('http://localhost:5173/#/panelx/list/PURCHASE_IN', { timeout: 60000 });
await page.waitForTimeout(6000);
const st = await page.evaluate(() => ({
  url: location.href,
  hasRail: !!document.querySelector('.doc-select-rail'),
  rootText: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 600),
  overlays: [...document.querySelectorAll('.el-message, .el-message-box, .el-notification')].map((d) => d.innerText.replace(/\s+/g, ' ')),
}));
console.log(JSON.stringify(st, null, 2));
console.log('console:', JSON.stringify(errs.slice(0, 12), null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-04.png' });
