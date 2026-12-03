// 第 12 轮:最终取证 —— 采购入库单两种排序对比 + 不合格品处理单(不应有下拉)+ 报表页(不应有下拉)
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');

const openPanel = async (code) => {
  await page.goto('http://localhost:5173/#/panelx/list/' + code, { timeout: 60000 });
  await page.reload({ timeout: 60000 });
  await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr, .el-table', { timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(2500);
};
const readRail = () => page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail');
  if (!rail) return { railFound: false };
  return {
    sortText: (rail.querySelector('.dsr-sort') || {}).innerText?.replace(/\s+/g, ' ').trim() ?? '(没有下拉)',
    hasSort: !!rail.querySelector('.dsr-sort'),
    countText: (rail.querySelector('.dsr-count-text') || {}).innerText?.replace(/\s+/g, ' ').trim() || '',
    rows: [...rail.querySelectorAll('.dsr-grid tbody tr')].slice(0, 10).map((tr) => tr.innerText.replace(/\s+/g, ' ').trim()),
  };
});

// A. 采购入库单 · 时间倒序
await page.evaluate(() => localStorage.removeItem('mes_rail_sort_PURCHASE_IN'));
await openPanel('PURCHASE_IN');
const A = await readRail();
console.log('=== A. 采购入库单 · 时间倒序 ===');
console.log(JSON.stringify(A, null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-12-a-time.png' });

// B. 采购入库单 · 未处理优先(点下拉)
await page.click('.doc-select-rail .dsr-sort');
await page.waitForTimeout(700);
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-12-a2-dropdown.png' });
await page.click('text="未处理优先"');
await page.waitForTimeout(2500);
const B = await readRail();
console.log('=== B. 采购入库单 · 未处理优先 ===');
console.log(JSON.stringify(B, null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-12-b-pending.png' });

// C. 不合格品处理单(制程):不应有下拉
await openPanel('QC_BHC');
const C = await readRail();
console.log('=== C. QC_BHC 不合格品处理单(制程) ===');
console.log(JSON.stringify({ railFound: C.railFound, hasSort: C.hasSort, sortText: C.sortText, countText: C.countText, firstRows: (C.rows || []).slice(0, 3) }, null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-12-c-qcbhc.png' });
