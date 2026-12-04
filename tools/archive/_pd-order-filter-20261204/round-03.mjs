// 第 3 轮:合单生单选单弹窗 —— 默认隐藏「全部完成」的单,勾「不过滤」才出现
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 });
await page.reload({ timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 45000 });
await page.waitForTimeout(1800);

// 打开合单生单选单弹窗
await page.click('text="合单生单"');
await page.waitForSelector('.mpd-dialog', { timeout: 30000 });
await page.waitForTimeout(2600);

const snap = () => page.evaluate(() => {
  const dlg = document.querySelector('.mpd');
  if (!dlg) return { dlg: false };
  const docs = [...new Set([...dlg.querySelectorAll('tbody tr')].map((tr) => (tr.innerText || '').split('\t')[0].trim()))];
  const doneLines = (dlg.innerText.match(/已完成/g) || []).length;
  return {
    checkbox: [...dlg.querySelectorAll('.el-checkbox')].map((c) => ({
      text: (c.innerText || '').trim(), checked: c.classList.contains('is-checked'),
    })).filter((c) => c.text === '不过滤'),
    sum: (dlg.querySelector('.mpd-sum') || {}).innerText?.replace(/\s+/g, ' ').trim() || '',
    firstDocs: docs.slice(0, 6),
    doneTagCount: doneLines,
  };
});

console.log('=== 默认(不过滤 未勾) ===');
console.log(JSON.stringify(await snap(), null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/merge-default.png' });

// 勾上「不过滤」
await page.click('.mpd .el-checkbox__label:has-text("不过滤")').catch(async () => {
  const box = await page.evaluate(() => {
    const el = [...document.querySelectorAll('.mpd .el-checkbox')].find((c) => (c.innerText || '').trim() === '不过滤');
    if (!el) return false;
    el.click();
    return true;
  });
  return box;
});
await page.waitForTimeout(2600);
console.log('=== 勾上 不过滤 ===');
console.log(JSON.stringify(await snap(), null, 2));
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/merge-alldone.png' });
