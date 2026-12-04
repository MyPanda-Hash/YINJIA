// round-05: 用 ?focus=YJ-20261105-01 定位到有「已打印待生单」的单 → 生单(分批送料) → 读批次号是否自由 + 下层表列
const task = await taskSpace(41);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER?focus=YJ-20261105-01', { timeout: 60000 });
await sleep(7000);
console.log('定位后单据:', await page.evaluate(() => (document.body.innerText.match(/单据：\S+/) || [''])[0]));

// 开「生单」组的主操作(采购订单这一跳 = 分批送料)
const opened = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tools .tb-group')].find((el) => (el.textContent || '').includes('生单'));
  if (!g) return 'no group';
  const main = g.querySelector('.tb-main');
  if (!main) return 'no main';
  main.click();
  return (main.textContent || '').trim();
});
console.log('点生单主操作:', opened);
await sleep(3500);

console.log(JSON.stringify(await page.evaluate(() => {
  const vis = (el) => !!el && el.getBoundingClientRect().height > 0;
  const d = [...document.querySelectorAll('.el-dialog')]
    .find((el) => vis(el) && /分批送料|生单/.test((el.querySelector('.el-dialog__title') || {}).textContent || ''));
  if (!d) return { found: false, titles: [...document.querySelectorAll('.el-dialog')].filter(vis).map((x) => (x.querySelector('.el-dialog__title') || {}).textContent) };
  const inp = d.querySelector('.bsd-batch-inp input');
  // 勾下层已打印行(若有):点其选择框
  const printed = d.querySelector('.bsd-printed');
  const printedSel = printed ? printed.querySelector('tbody .el-checkbox') : null;
  if (printedSel) printedSel.click();
  return {
    found: true,
    title: (d.querySelector('.el-dialog__title') || {}).textContent || '',
    printedSection: !!printed,
    printedTitle: printed ? (d.querySelector('.bsd-printed-title') || {}).innerText.replace(/\s+/g, ' ').trim() : '',
    printedHead: printed ? [...printed.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean) : [],
    printedRows: printed ? printed.querySelectorAll('tbody tr').length : 0,
    printedFirstRow: printed && printed.querySelector('tbody tr') ? printed.querySelector('tbody tr').innerText.replace(/\s+/g, ' ').slice(0, 140) : '',
    batchValue: inp ? inp.value : null,
    batchDisabledAtOpen: inp ? inp.disabled : null,
    barText: (d.querySelector('.bsd-bar') || {}).innerText ? d.querySelector('.bsd-bar').innerText.replace(/\s+/g, ' ').trim().slice(0, 160) : '',
  };
}), null, 2));

// 勾完再读一次批次号输入框(核心:勾了已打印行后它还应该是可填的)
await sleep(800);
console.log('勾选后:', JSON.stringify(await page.evaluate(() => {
  const vis = (el) => !!el && el.getBoundingClientRect().height > 0;
  const d = [...document.querySelectorAll('.el-dialog')].find((el) => vis(el) && /分批送料/.test((el.querySelector('.el-dialog__title') || {}).textContent || ''));
  if (!d) return { found: false };
  const inp = d.querySelector('.bsd-batch-inp input');
  return {
    batchValue: inp ? inp.value : null,
    batchDisabled: inp ? inp.disabled : null,
    lockTip: (d.querySelector('.bsd-batch-lock') || {}).textContent || '(无锁定提示,符合预期)',
    totalText: (d.querySelector('.bsd-total, .bsd-foot') || {}).innerText ? d.querySelector('.bsd-total, .bsd-foot').innerText.replace(/\s+/g, ' ').trim() : '',
  };
})));
