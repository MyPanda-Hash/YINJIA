// round-12: 关掉误开的「打印采购订单」→ hover「打印」组 → 找 .tb-menu 菜单项 → 点「打印材料码」
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);
await sleep(500);

// ① 关掉当前对话框(ESC + 取消按钮兜底)
await page.keyboard.press('Escape').catch(() => {});
await sleep(700);
const stillOpen = await page.evaluate(() => [...document.querySelectorAll('.el-dialog')]
  .filter((d) => d.getBoundingClientRect().height > 0)
  .map((d) => (d.querySelector('.el-dialog__title') || {}).textContent || ''));
console.log('仍打开的对话框:', JSON.stringify(stillOpen));

if (stillOpen.length) {
  await page.evaluate(() => {
    const d = [...document.querySelectorAll('.el-dialog')].find((x) => x.getBoundingClientRect().height > 0);
    const btn = [...d.querySelectorAll('.el-dialog__footer button')].find((b) => /取消|关闭/.test(b.textContent || ''));
    if (btn) btn.click();
    const x = d.querySelector('.el-dialog__headerbtn');
    if (!btn && x) x.click();
  });
  await sleep(800);
}

// ② hover 打印组
const box = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tools .tb-group')].find((el) => (el.textContent || '').includes('打印'));
  if (!g) return null;
  const b = g.getBoundingClientRect();
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), w: Math.round(b.width) };
});
console.log('打印组位置:', JSON.stringify(box));
await page.mouse.move(box.x, box.y, { label: 'hover 打印组' });
await sleep(900);

const menu = await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  const nodes = [...document.querySelectorAll('body *')].filter((el) => vis(el) && /tb-menu|ctx-item|tb-drop/.test(el.className || ''));
  return nodes.map((el) => ({ cls: el.className, text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40), kids: el.children.length }));
});
console.log('hover 后菜单节点:', JSON.stringify(menu));

const clicked = await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  const it = [...document.querySelectorAll('body *')]
    .find((el) => vis(el) && /ctx-item/.test(el.className || '') && (el.textContent || '').replace(/\s+/g, ' ').trim() === '打印材料码');
  if (!it) return false;
  it.click();
  return true;
});
console.log('点打印材料码:', clicked);
await sleep(2600);

const dlg = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')]
    .find((el) => (el.textContent || '').includes('打印材料码') && el.getBoundingClientRect().height > 0);
  if (!d) return { found: false };
  const bar = d.querySelector('.mlq-bar');
  const stage = d.querySelector('.mlq-stage');
  const dateInput = d.querySelector('.mlq-prod-inp input');
  return {
    found: true,
    title: (d.querySelector('.el-dialog__title') || {}).textContent || '',
    barText: bar ? bar.innerText.replace(/\s+/g, ' ').trim() : '',
    hasBatchInput: !!d.querySelector('.mlq-batch-inp'),
    prodInputValue: dateInput ? dateInput.value : null,
    stageLines: stage ? [...stage.querySelectorAll('.mlq-stage-line')].map((s) => s.textContent.trim()) : [],
    firstRow: d.querySelector('.el-table__body-wrapper tbody tr') ? d.querySelector('.el-table__body-wrapper tbody tr').innerText.replace(/\s+/g, ' ').slice(0, 220) : '',
    footText: d.querySelector('.mlq-foot') ? d.querySelector('.mlq-foot').innerText.replace(/\s+/g, ' ').trim() : '',
  };
});
console.log('弹窗:', JSON.stringify(dlg, null, 2));
