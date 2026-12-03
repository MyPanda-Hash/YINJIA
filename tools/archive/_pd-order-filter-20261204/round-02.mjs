// 第 2 轮:采购订单 / 销售订单 左栏两段页签(未完成 / 全部)—— 页签、默认行、切页签后的差异
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');

const openPanel = async (code) => {
  await page.goto('http://localhost:5173/#/panelx/list/' + code, { timeout: 60000 });
  await page.reload({ timeout: 60000 });
  await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 45000 });
  await page.waitForTimeout(2000);
};
const readRail = () => page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail');
  if (!rail) return { railFound: false };
  const tabs = [...rail.querySelectorAll('.dsr-tab')].map((t) => ({
    text: t.innerText.trim(), active: t.classList.contains('active'),
  }));
  const rows = [...rail.querySelectorAll('.dsr-grid tbody tr')].slice(0, 6).map((tr) => tr.innerText.replace(/\s+/g, ' ').trim());
  return { tabs, count: (rail.querySelector('.dsr-count-text') || {}).innerText?.replace(/\s+/g, ' ').trim() || '', rows };
});

// A. 采购订单:默认页签
await openPanel('PU_ORDER');
console.log('=== PU_ORDER 默认 ===');
console.log(JSON.stringify(await readRail(), null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/pu-todo.png' });

// 切「全部」
await page.click('.doc-select-rail .dsr-tab:nth-child(2)');
await page.waitForTimeout(2500);
console.log('=== PU_ORDER 全部 ===');
console.log(JSON.stringify(await readRail(), null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/pu-all.png' });

// B. 接口量测:两个页签各自的状态分布
const tally = await page.evaluate(async () => {
  const tok = localStorage.getItem('mes_token') || '';
  const q = async (panelCode, tab) => {
    const condition = tab === 'all' ? {} : { _statusTab: tab };
    const r = await fetch('/api/px/queryFormDataList', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
      body: JSON.stringify({ panelCode, pageNo: 1, pageSize: 400, condition }),
    });
    const j = await r.json();
    const list = j.data?.list || [];
    const stat = {};
    for (const d of list) stat[d['单据状态'] || '(空)'] = (stat[d['单据状态'] || '(空)'] || 0) + 1;
    return { total: j.data?.totalSize, got: list.length, stat };
  };
  return {
    PU_todo: await q('PU_ORDER', 'todo'), PU_all: await q('PU_ORDER', 'all'),
    SO_todo: await q('SO_ORDER', 'todo'), SO_all: await q('SO_ORDER', 'all'),
  };
});
console.log('=== 接口分布 ===');
console.log(JSON.stringify(tally, null, 2));
