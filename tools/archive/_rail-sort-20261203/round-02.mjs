// 第 2 轮:进采购入库单面板,截图 + 取左栏(DocSelectRail)结构,确认现在排序与控件位置
const fs = await import('node:fs/promises');
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
await page.goto('http://localhost:5173/#/panelx/list/PURCHASE_IN', { timeout: 60000 });
await page.waitForSelector('.doc-select-rail', { timeout: 30000 }).catch(() => console.log('no rail'));
await page.waitForTimeout(2500);
const info = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail');
  const head = rail ? rail.querySelector('.dsr-filters') : null;
  const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')].slice(0, 8).map((tr) => tr.innerText.replace(/\s+/g, ' ')) : [];
  const ths = rail ? [...rail.querySelectorAll('.dsr-grid thead th')].map((th) => th.innerText.trim()) : [];
  return {
    railFound: !!rail,
    railWidth: rail ? Math.round(rail.getBoundingClientRect().width) : 0,
    headText: head ? head.innerText.replace(/\s+/g, ' ') : '',
    pagerText: rail && rail.querySelector('.dsr-pager') ? rail.querySelector('.dsr-pager').innerText.replace(/\s+/g, ' ') : '',
    ths, rows,
  };
});
console.log(JSON.stringify(info, null, 2));
await page.setWindowBounds?.('normal').catch(() => {});
const shot = await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-rail-sort-20261203/round-02.png' });
console.log({ shot });
