// round-02: 模糊搜索定位 YJ-20261105-01(有已打印待生单) → 生单 ▼ → 分批送料 → 读批次号输入框与下层表
const task = await taskSpace(41);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

// ① 模糊搜索定位单据
const typed = await page.evaluate(() => {
  const inp = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('模糊搜索'));
  if (!inp) return false;
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(inp, 'YJ-20261105-01');
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  inp.dispatchEvent(new Event('change', { bubbles: true }));
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
  return true;
});
console.log('输入模糊搜索:', typed);
await sleep(3500);
console.log('当前单据:', await page.evaluate(() => (document.body.innerText.match(/单据：\S+/) || [''])[0]));

// ② 打开「生单 ▼」下拉
const caret = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tools .tb-group')].find((el) => (el.textContent || '').includes('生单'));
  if (!g) return null;
  const c = g.querySelector('.tb-caret');
  const b = (c || g).getBoundingClientRect();
  return { hasCaret: !!c, x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
});
console.log('生单组:', JSON.stringify(caret));
await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tools .tb-group')].find((el) => (el.textContent || '').includes('生单'));
  const c = g && g.querySelector('.tb-caret');
  if (c) c.click();
});
await sleep(900);
const items = await page.evaluate(() => [...document.querySelectorAll('.tb-menu .ctx-item')]
  .filter((el) => el.getBoundingClientRect().height > 0)
  .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()));
console.log('生单下拉:', JSON.stringify(items));

// ③ 点「分批送料」
const clicked = await page.evaluate(() => {
  const it = [...document.querySelectorAll('.tb-menu .ctx-item')]
    .find((el) => (el.textContent || '').replace(/\s+/g, ' ').trim() === '分批送料');
  if (!it) return false;
  it.click();
  return true;
});
console.log('点分批送料:', clicked);
await sleep(3000);

// ④ 读对话框:批次号输入框是否被锁 + 下层表列
console.log(JSON.stringify(await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')]
    .find((el) => (el.textContent || '').includes('分批送料') && el.getBoundingClientRect().height > 0);
  if (!d) return { found: false, titles: [...document.querySelectorAll('.el-dialog')].map((x) => (x.querySelector('.el-dialog__title') || {}).textContent) };
  const inp = d.querySelector('.bsd-batch-inp input');
  const tables = [...d.querySelectorAll('.el-table')].map((t) => ({
    head: [...t.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
    rows: t.querySelectorAll('tbody tr').length,
  }));
  return {
    found: true,
    title: (d.querySelector('.el-dialog__title') || {}).textContent || '',
    batchValue: inp ? inp.value : null,
    batchDisabled: inp ? inp.disabled : null,
    lockTip: (d.querySelector('.bsd-batch-lock') || {}).textContent || '',
    bar: (d.querySelector('.bsd-bar') || {}).innerText ? d.querySelector('.bsd-bar').innerText.replace(/\s+/g, ' ').trim().slice(0, 200) : '',
    tables,
    printedTitle: (d.querySelector('.bsd-printed-title') || {}).innerText ? d.querySelector('.bsd-printed-title').innerText.replace(/\s+/g, ' ').trim() : '',
  };
}), null, 2));
