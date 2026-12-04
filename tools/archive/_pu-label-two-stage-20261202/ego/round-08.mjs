// round-08: 采购订单列表 → 选中第一行 → 打印 ▾ → 打印材料码 → 读弹窗事实
const SHOT = 'C:/Users/Lenovo/ego/pu-label-two-stage-20261202';
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

await page.waitForTimeout(1000);

// ① 列表页工具栏文本
const tb = await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  return {
    hash: location.hash,
    tools: [...document.querySelectorAll('.tools *')].filter((el) => vis(el) && el.children.length === 0 && (el.textContent || '').trim())
      .map((el) => (el.textContent || '').trim()).slice(0, 40),
  };
});
console.log('工具栏:', JSON.stringify(tb.tools));

// ② 选中第一行(点行内非复选框的单元格)
const picked = await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-table')].find((el) => el.getBoundingClientRect().height > 120);
  if (!t) return null;
  const tr = t.querySelector('tbody tr');
  if (!tr) return null;
  const td = [...tr.querySelectorAll('td')][2] || tr.querySelectorAll('td')[0];
  td.click();
  return tr.innerText.replace(/\s+/g, ' ').slice(0, 120);
});
console.log('选中行:', JSON.stringify(picked));
await sleep(1200);

// ③ 打开「打印 ▾」下拉
const opened = await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  const cands = [...document.querySelectorAll('.tools button, .tools .tb-btn, .tools span, .tools div')]
    .filter((el) => vis(el) && (el.textContent || '').replace(/\s+/g, ' ').trim() === '打印');
  const btn = cands[cands.length - 1];
  if (!btn) return false;
  btn.click();
  return true;
});
console.log('点打印:', opened);
await sleep(900);

const items = await page.evaluate(() => [...document.querySelectorAll('.ctx-item, .el-dropdown-menu__item, .tb-drop li')]
  .filter((el) => el.getBoundingClientRect().height > 0)
  .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim()));
console.log('下拉项:', JSON.stringify(items));

// ④ 点「打印材料码」
const clicked = await page.evaluate(() => {
  const it = [...document.querySelectorAll('.ctx-item, .el-dropdown-menu__item, .tb-drop li')]
    .find((el) => (el.textContent || '').replace(/\s+/g, ' ').trim() === '打印材料码');
  if (!it) return false;
  it.click();
  return true;
});
console.log('点打印材料码:', clicked);
await sleep(2500);

// ⑤ 弹窗事实
const dlg = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((el) => (el.textContent || '').includes('打印材料码') && el.getBoundingClientRect().height > 0);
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
    rows: d.querySelectorAll('.el-table__body-wrapper tbody tr').length,
    footText: (d.querySelector('.mlq-foot') || {}).innerText || '',
  };
});
console.log('弹窗:', JSON.stringify(dlg, null, 2));

try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
  await sleep(500);
} catch (e) { console.log('restore skip: ' + e.message); }
await page.screenshot({ path: `${SHOT}/round-08-dialog.png` }).catch((e) => console.log('shot fail: ' + e.message));
console.log('shot done');
