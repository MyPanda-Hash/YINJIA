// round-07: 生单(分批送料) → 读「已打印待生单」列 + 勾上后批次号输入框是否仍自由
const SHOT = 'C:/Users/Lenovo/ego/pu-label-free-generate-20261202';
const task = await taskSpace(41);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

// 生单组主操作 = 分批送料
const opened = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tools .tb-group')].find((el) => (el.textContent || '').includes('生单'));
  const main = g && g.querySelector('.tb-main');
  if (!main) return 'no main';
  main.click();
  return (main.textContent || '').trim();
});
console.log('点生单:', opened);
await sleep(3500);

const before = await page.evaluate(() => {
  const vis = (el) => !!el && el.getBoundingClientRect().height > 0;
  const d = [...document.querySelectorAll('.el-dialog')].find((el) => vis(el) && /分批送料/.test((el.querySelector('.el-dialog__title') || {}).textContent || ''));
  if (!d) return { found: false, titles: [...document.querySelectorAll('.el-dialog')].filter(vis).map((x) => (x.querySelector('.el-dialog__title') || {}).textContent) };
  const inp = d.querySelector('.bsd-batch-inp input');
  const printed = d.querySelector('.bsd-printed');
  return {
    found: true,
    title: (d.querySelector('.el-dialog__title') || {}).textContent || '',
    printedSection: !!printed,
    printedTitle: printed ? (d.querySelector('.bsd-printed-title') || {}).innerText.replace(/\s+/g, ' ').trim() : '',
    printedCols: printed ? [...printed.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean) : [],
    printedRows: printed ? printed.querySelectorAll('tbody tr').length : 0,
    printedFirst: printed && printed.querySelector('tbody tr') ? printed.querySelector('tbody tr').innerText.replace(/\s+/g, ' ').slice(0, 150) : '',
    batchValue: inp ? inp.value : null,
    batchDisabled: inp ? inp.disabled : null,
    hasLockTip: !!d.querySelector('.bsd-batch-lock'),
  };
});
console.log('开窗时:', JSON.stringify(before, null, 2));

// 勾一张「已打印待生单」行
const checked = await page.evaluate(() => {
  const vis = (el) => !!el && el.getBoundingClientRect().height > 0;
  const d = [...document.querySelectorAll('.el-dialog')].find((el) => vis(el) && /分批送料/.test((el.querySelector('.el-dialog__title') || {}).textContent || ''));
  if (!d) return 'no dialog';
  const printed = d.querySelector('.bsd-printed');
  if (!printed) return 'no printed section';
  const cb = printed.querySelector('tbody .el-checkbox');
  if (!cb) return 'no checkbox';
  cb.click();
  return 'clicked';
});
console.log('勾下层行:', checked);
await sleep(1200);

console.log('勾选后:', JSON.stringify(await page.evaluate(() => {
  const vis = (el) => !!el && el.getBoundingClientRect().height > 0;
  const d = [...document.querySelectorAll('.el-dialog')].find((el) => vis(el) && /分批送料/.test((el.querySelector('.el-dialog__title') || {}).textContent || ''));
  if (!d) return { found: false };
  const inp = d.querySelector('.bsd-batch-inp input');
  const printed = d.querySelector('.bsd-printed');
  return {
    batchValue: inp ? inp.value : null,
    batchDisabled: inp ? inp.disabled : null,
    hasLockTip: !!d.querySelector('.bsd-batch-lock'),
    checkedRows: printed ? printed.querySelectorAll('tbody tr.el-table__row td .el-checkbox.is-checked').length + printed.querySelectorAll('tbody .el-checkbox.is-checked').length : 0,
    total: [...d.querySelectorAll('*')].filter((el) => el.children.length === 0 && /本次合计/.test(el.textContent || '')).map((el) => (el.textContent || '').trim())[0] || '',
  };
}, null, 2)));

try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
  await sleep(400);
  await page.screenshot({ path: `${SHOT}/round-07-free-batch.png` });
  console.log('shot ok');
} catch (e) { console.log('shot skip: ' + e.message.split('\n')[0]); }
