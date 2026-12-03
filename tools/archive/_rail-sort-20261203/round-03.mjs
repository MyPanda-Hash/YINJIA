// 第 3 轮:采购入库单左栏「未处理优先」下拉 —— 存在性 + 默认值 + 切换后的行序 + 记忆
const fs = await import('node:fs/promises');
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');

const readRail = () => page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail');
  if (!rail) return { railFound: false };
  const sel = rail.querySelector('.dsr-sort');
  const rows = [...rail.querySelectorAll('.dsr-grid tbody tr')].slice(0, 6)
    .map((tr) => tr.innerText.replace(/\s+/g, ' ').trim());
  return {
    railFound: true,
    sortVisible: !!sel,
    sortText: sel ? sel.innerText.replace(/\s+/g, ' ').trim() : '',
    countText: (rail.querySelector('.dsr-count-text') || {}).innerText?.replace(/\s+/g, ' ').trim() || '',
    rows,
  };
});

await page.goto('http://localhost:5173/#/panelx/list/PURCHASE_IN', { timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 40000 });
await page.waitForTimeout(1200);
console.log('--- 默认(时间倒序) ---');
console.log(JSON.stringify(await readRail(), null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-03-a-time.png' });

// 打开排序下拉,选「未处理优先」
await page.click('.doc-select-rail .dsr-sort');
await page.waitForSelector('.el-select-dropdown__item', { timeout: 10000 });
const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')]
  .map((d) => d.innerText.replace(/\s+/g, ' ').trim()));
console.log('下拉选项:', JSON.stringify(opts));
await page.click('text="未处理优先"');
await page.waitForTimeout(2500);
console.log('--- 切换后(未处理优先) ---');
console.log(JSON.stringify(await readRail(), null, 2));
console.log('localStorage:', await page.evaluate(() => localStorage.getItem('mes_rail_sort_PURCHASE_IN')));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-03-b-pending.png' });

// 刷新页面:选择必须记得住
await page.reload({ timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 40000 });
await page.waitForTimeout(1500);
console.log('--- 刷新后(应仍是未处理优先) ---');
console.log(JSON.stringify(await readRail(), null, 2));
