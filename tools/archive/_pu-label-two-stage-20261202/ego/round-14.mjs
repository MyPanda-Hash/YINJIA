// round-14: 点「打印材料码」→ 读弹窗事实(批次号输入应不存在 / 生产日期=今天 / 两段式提示在)
const SHOT = 'C:/Users/Lenovo/ego/pu-label-two-stage-20261202';
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

const clicked = await page.evaluate(() => {
  const vis = (el) => el.getBoundingClientRect().height > 0;
  const it = [...document.querySelectorAll('.tb-menu .ctx-item')]
    .find((el) => vis(el) && (el.textContent || '').trim() === '打印材料码');
  if (!it) return false;
  it.click();
  return true;
});
console.log('点打印材料码:', clicked);
await sleep(3000);

const dlg = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')]
    .find((el) => (el.textContent || '').includes('打印材料码') && el.getBoundingClientRect().height > 0);
  if (!d) return { found: false };
  const bar = d.querySelector('.mlq-bar');
  const stage = d.querySelector('.mlq-stage');
  const dateInput = d.querySelector('.mlq-prod-inp input');
  const batchInputs = [...d.querySelectorAll('input')].map((i) => ({
    cls: i.className,
    placeholder: i.placeholder,
    value: i.value,
  }));
  return {
    found: true,
    title: (d.querySelector('.el-dialog__title') || {}).textContent || '',
    barText: bar ? bar.innerText.replace(/\s+/g, ' ').trim() : '',
    hasBatchInput: !!d.querySelector('.mlq-batch-inp'),
    prodInputValue: dateInput ? dateInput.value : null,
    stageLines: stage ? [...stage.querySelectorAll('.mlq-stage-line')].map((s) => s.textContent.trim()) : [],
    inputs: batchInputs.slice(0, 6),
    rows: [...d.querySelectorAll('.el-table__body-wrapper tbody tr')].slice(0, 3).map((tr) => tr.innerText.replace(/\s+/g, ' ').slice(0, 200)),
    footText: d.querySelector('.mlq-foot') ? d.querySelector('.mlq-foot').innerText.replace(/\s+/g, ' ').trim() : '',
    today: new Date().toLocaleDateString('sv-SE'),
  };
});
console.log('弹窗:', JSON.stringify(dlg, null, 2));

try {
  const w = await page.cdp('Browser.getWindowForTarget', {});
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
  await sleep(400);
} catch (e) { console.log('restore skip: ' + e.message); }
await page.screenshot({ path: `${SHOT}/round-14-dialog.png` }).catch(async (e) => {
  console.log('shot fail: ' + e.message);
  const png = await page.cdp('Page.captureScreenshot', { format: 'png' });
  const fs = await import('node:fs/promises');
  await fs.writeFile(`${SHOT}/round-14-dialog.png`, Buffer.from(png.data, 'base64'));
});
console.log('shot ok');
