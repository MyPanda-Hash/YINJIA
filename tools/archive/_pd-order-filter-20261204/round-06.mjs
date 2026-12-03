// 第 6 轮:打开「生单 ▾」→ 点「合单生单」→ 验选单弹窗的「不过滤」
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 });
await page.reload({ timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 45000 });
await page.waitForTimeout(5000);

// 生单下拉
await page.click('text="生单"');
await page.waitForTimeout(900);
const items = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item')]
  .map((d) => (d.innerText || '').replace(/\s+/g, ' ').trim()));
console.log('生单下拉项:', JSON.stringify(items));
await page.click('text="合单生单"');
await page.waitForSelector('.mpd', { timeout: 30000 });
await page.waitForTimeout(2800);

const snap = () => page.evaluate(() => {
  const dlg = document.querySelector('.mpd');
  if (!dlg) return { dlg: false };
  const box = [...dlg.querySelectorAll('.el-checkbox')].find((c) => (c.innerText || '').trim() === '不过滤');
  const docs = [...new Set([...dlg.querySelectorAll('tbody tr')].map((tr) => {
    const tds = [...tr.querySelectorAll('td')];
    return (tds[2]?.innerText || '').trim();          // 第 3 列 = 单据编号
  }).filter(Boolean))];
  return {
    noFilter: box ? { checked: box.classList.contains('is-checked'), text: box.innerText.trim() } : null,
    sum: (dlg.querySelector('.mpd-sum') || {}).innerText?.replace(/\s+/g, ' ').trim() || '',
    doneTagCount: (dlg.innerText.match(/已完成/g) || []).length,
    firstDocs: docs.slice(0, 8),
    docCount: docs.length,
  };
});

console.log('=== 默认(不过滤 不勾) ===');
console.log(JSON.stringify(await snap(), null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/merge-default.png' });

const clicked = await page.evaluate(() => {
  const dlg = document.querySelector('.mpd');
  const box = [...dlg.querySelectorAll('.el-checkbox')].find((c) => (c.innerText || '').trim() === '不过滤');
  if (!box) return false;
  box.click();
  return true;
});
await page.waitForTimeout(3000);
console.log('=== 勾上 不过滤(click=' + clicked + ') ===');
console.log(JSON.stringify(await snap(), null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/merge-alldone.png' });
