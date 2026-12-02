// round-11: 点「打印」组的 caret ▼ → 打开下拉 → 点「打印材料码」→ 读弹窗事实
const SHOT = 'C:/Users/Lenovo/ego/pu-label-two-stage-20261202';
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);
await sleep(500);

const group = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tools .tb-group')].find((el) => (el.textContent || '').includes('打印'));
  if (!g) return null;
  const main = g.querySelector('.tb-main');
  const caret = g.querySelector('.tb-caret');
  const box = (caret || main).getBoundingClientRect();
  return {
    cls: g.className,
    mainDisabled: /disabled/.test(main ? main.className : ''),
    text: (g.textContent || '').replace(/\s+/g, ' ').trim(),
    x: Math.round(box.x + box.width / 2),
    y: Math.round(box.y + box.height / 2),
  };
});
console.log('打印组:', JSON.stringify(group));
if (!group) throw new Error('找不到打印工具栏组');

await page.mouse.click(group.x, group.y, { label: '打开打印下拉' });
await sleep(1000);

const items = await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  return [...document.querySelectorAll('body *')]
    .filter((el) => vis(el) && /ctx-item|el-dropdown-menu__item/.test(el.className || ''))
    .map((el) => ({ cls: el.className, text: (el.textContent || '').replace(/\s+/g, ' ').trim() }));
});
console.log('下拉项:', JSON.stringify(items));

const clicked = await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  const it = [...document.querySelectorAll('body *')]
    .find((el) => vis(el) && /ctx-item|el-dropdown-menu__item/.test(el.className || '')
      && (el.textContent || '').replace(/\s+/g, ' ').trim() === '打印材料码');
  if (!it) return false;
  it.click();
  return true;
});
console.log('点打印材料码:', clicked);
await sleep(2500);

const dlg = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')]
    .find((el) => (el.textContent || '').includes('打印材料码') && el.getBoundingClientRect().height > 0);
  if (!d) return { found: false, dialogs: [...document.querySelectorAll('.el-dialog')].map((x) => (x.querySelector('.el-dialog__title') || {}).textContent || '') };
  const bar = d.querySelector('.mlq-bar');
  const stage = d.querySelector('.mlq-stage');
  const dateInput = d.querySelector('.mlq-prod-inp input');
  const rowsEls = [...d.querySelectorAll('.el-table')].filter((t) => t.getBoundingClientRect().height > 0);
  return {
    found: true,
    title: (d.querySelector('.el-dialog__title') || {}).textContent || '',
    barText: bar ? bar.innerText.replace(/\s+/g, ' ').trim() : '',
    hasBatchInput: !!d.querySelector('.mlq-batch-inp'),
    prodInputValue: dateInput ? dateInput.value : null,
    stageLines: stage ? [...stage.querySelectorAll('.mlq-stage-line')].map((s) => s.textContent.trim()) : [],
    tables: rowsEls.map((t) => ({
      head: [...t.querySelectorAll('thead th')].map((th) => (th.textContent || '').trim()).filter(Boolean),
      rows: t.querySelectorAll('tbody tr').length,
      first: t.querySelector('tbody tr') ? t.querySelector('tbody tr').innerText.replace(/\s+/g, ' ').slice(0, 200) : '',
    })),
    footText: (d.querySelector('.mlq-foot') || {}).innerText ? d.querySelector('.mlq-foot').innerText.replace(/\s+/g, ' ').trim() : '',
  };
});
console.log('弹窗:', JSON.stringify(dlg, null, 2));
