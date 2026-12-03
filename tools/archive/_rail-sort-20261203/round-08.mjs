// 第 8 轮:验收 —— 默认(时间倒序) → 切「未处理优先」→ 行序变化 → 刷新后仍记得
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');

const readRail = () => page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail');
  if (!rail) return { railFound: false };
  const sel = rail.querySelector('.dsr-sort');
  const rows = [...rail.querySelectorAll('.dsr-grid tbody tr')].slice(0, 8)
    .map((tr) => tr.innerText.replace(/\s+/g, ' ').trim());
  return {
    railFound: true,
    sortText: sel ? sel.innerText.replace(/\s+/g, ' ').trim() : '(没有下拉)',
    countText: (rail.querySelector('.dsr-count-text') || {}).innerText?.replace(/\s+/g, ' ').trim() || '',
    rows,
  };
});

// 清掉上次实验留下的本地记忆,从缺省态开始
await page.evaluate(() => localStorage.removeItem('mes_rail_sort_PURCHASE_IN'));
await page.goto('http://localhost:5173/#/panelx/list/PURCHASE_IN', { timeout: 60000 });
await page.reload({ timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 40000 });
await page.waitForTimeout(1200);
console.log('=== A. 缺省(时间倒序) ===');
console.log(JSON.stringify(await readRail(), null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-08-a-time.png' });

// 打开下拉,确认两个选项
await page.click('.doc-select-rail .dsr-sort');
await page.waitForSelector('.el-select-dropdown__item', { timeout: 10000 });
console.log('下拉选项:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')]
  .map((d) => d.innerText.replace(/\s+/g, ' ').trim()))));
await page.click('text="未处理优先"');
await page.waitForTimeout(2500);
console.log('=== B. 未处理优先 ===');
console.log(JSON.stringify(await readRail(), null, 2));
console.log('localStorage:', await page.evaluate(() => localStorage.getItem('mes_rail_sort_PURCHASE_IN')));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-08-b-pending.png' });

// 页面里直接打接口对比:sortMode 不带 / 带 pending(看首条是不是同一批)
const api = await page.evaluate(async () => {
  const tok = localStorage.getItem('mes_token') || '';
  const q = async (body) => {
    const r = await fetch('/api/px/queryFormDataList', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
      body: JSON.stringify({ panelCode: 'PURCHASE_IN', pageNo: 1, pageSize: 5, condition: {}, ...body }),
    });
    const j = await r.json();
    return (j.data?.list || []).map((d) => `${d['编号']} ${d['单据状态']} 转ERP=${d['是否已转ERP'] || '(空)'}`);
  };
  return { time: await q({}), pending: await q({ sortMode: 'pending' }) };
});
console.log('接口对比 time   :', JSON.stringify(api.time, null, 2));
console.log('接口对比 pending:', JSON.stringify(api.pending, null, 2));

// 刷新:选择记得住
await page.reload({ timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 40000 });
await page.waitForTimeout(1500);
console.log('=== C. 刷新后(应仍是未处理优先) ===');
console.log(JSON.stringify(await readRail(), null, 2));
