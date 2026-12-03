// 第 10 轮:界面验收(后端已修好转发层)—— 时间倒序 vs 未处理优先 左栏可见行对比 + 刷新记忆
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');

const readRail = () => page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail');
  if (!rail) return { railFound: false };
  const sel = rail.querySelector('.dsr-sort');
  const rows = [...rail.querySelectorAll('.dsr-grid tbody tr')].slice(0, 12)
    .map((tr) => tr.innerText.replace(/\s+/g, ' ').trim());
  return {
    sortText: sel ? sel.innerText.replace(/\s+/g, ' ').trim() : '(没有下拉)',
    countText: (rail.querySelector('.dsr-count-text') || {}).innerText?.replace(/\s+/g, ' ').trim() || '',
    rows,
  };
});

await page.evaluate(() => localStorage.removeItem('mes_rail_sort_PURCHASE_IN'));
await page.goto('http://localhost:5173/#/panelx/list/PURCHASE_IN', { timeout: 60000 });
await page.reload({ timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 40000 });
await page.waitForTimeout(1500);
const A = await readRail();
console.log('=== A. 时间倒序 ===');
console.log(JSON.stringify(A, null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-10-a-time.png' });

await page.click('.doc-select-rail .dsr-sort');
await page.waitForTimeout(600);
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-10-a2-dropdown.png' });
await page.click('text="未处理优先"');
await page.waitForTimeout(2500);
const B = await readRail();
console.log('=== B. 未处理优先 ===');
console.log(JSON.stringify(B, null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-10-b-pending.png' });

await page.reload({ timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 40000 });
await page.waitForTimeout(1500);
const C = await readRail();
console.log('=== C. 刷新后 ===');
console.log(JSON.stringify({ sortText: C.sortText, rows: C.rows.slice(0, 4) }, null, 2));
console.log('localStorage:', await page.evaluate(() => localStorage.getItem('mes_rail_sort_PURCHASE_IN')));
