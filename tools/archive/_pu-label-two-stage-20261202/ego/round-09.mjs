// round-09: 依次试几张「有已打印待生单」的单,直到「生单」主操作可用 → 打开分批送料读状态
const SHOT = 'C:/Users/Lenovo/ego/pu-label-free-generate-20261202';
const task = await taskSpace(41);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

const CANDIDATES = ['YJ-20261021-03', 'YJ-20261013-01', 'YJ-20261012-01', 'YJ-20260916-03'];

async function queryDoc(no) {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.tools button')].find((b) => (b.textContent || '').includes('查询'));
    if (btn) btn.click();
  });
  await sleep(1500);
  await page.evaluate((orderNo) => {
    const dlg = [...document.querySelectorAll('.el-dialog')].find((el) => (el.textContent || '').includes('单据编号') && el.getBoundingClientRect().height > 0);
    if (!dlg) return;
    const leaf = [...dlg.querySelectorAll('*')].filter((el) => el.children.length === 0 && (el.textContent || '').trim().replace(/[:：]$/, '') === '单据编号');
    for (const node of leaf) {
      let box = node.parentElement;
      for (let i = 0; i < 4 && box; i++) {
        const inp = box.querySelector('input');
        if (inp) {
          const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          set.call(inp, orderNo);
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          return;
        }
        box = box.parentElement;
      }
    }
  }, no);
  await sleep(300);
  await page.evaluate(() => {
    const dlg = [...document.querySelectorAll('.el-dialog')].find((el) => el.getBoundingClientRect().height > 0 && (el.textContent || '').includes('查询'));
    const btn = dlg && [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询');
    if (btn) btn.click();
  });
  await sleep(3800);
}

let target = '';
for (const no of CANDIDATES) {
  await queryDoc(no);
  const doc = await page.evaluate(() => (document.body.innerText.match(/单据：\S+/) || [''])[0]);
  const grp = await page.evaluate(() => {
    const g = [...document.querySelectorAll('.tools .tb-group')].find((el) => (el.textContent || '').includes('生单'));
    const main = g && g.querySelector('.tb-main');
    return main ? /disabled/.test(main.className) : null;
  });
  console.log(`试 ${no} → 当前单据 ${doc} / 生单主操作 disabled=${grp}`);
  if (doc.includes(no) && grp === false) { target = no; break; }
}
console.log('选中单据:', target || '(没有可用的)');

if (target) {
  await page.evaluate(() => {
    const g = [...document.querySelectorAll('.tools .tb-group')].find((el) => (el.textContent || '').includes('生单'));
    const main = g && g.querySelector('.tb-main');
    if (main) main.click();
  });
  await sleep(4000);
  const st = await page.evaluate(() => {
    const vis = (el) => !!el && el.getBoundingClientRect().height > 0;
    const ds = [...document.querySelectorAll('.el-dialog')].filter(vis);
    const d = ds.find((el) => /分批送料/.test((el.querySelector('.el-dialog__title') || {}).textContent || ''));
    if (!d) return { found: false, titles: ds.map((x) => (x.querySelector('.el-dialog__title') || {}).textContent) };
    const inp = d.querySelector('.bsd-batch-inp input');
    const printed = d.querySelector('.bsd-printed');
    if (printed) { const cb = printed.querySelector('tbody .el-checkbox'); if (cb) cb.click(); }
    return {
      found: true,
      title: (d.querySelector('.el-dialog__title') || {}).textContent || '',
      printedCols: printed ? [...printed.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean) : [],
      printedRows: printed ? printed.querySelectorAll('tbody tr').length : 0,
      printedTitle: printed ? (d.querySelector('.bsd-printed-title') || {}).innerText.replace(/\s+/g, ' ').trim() : '',
      batchValue: inp ? inp.value : null,
      batchDisabledAtOpen: inp ? inp.disabled : null,
      hasLockTip: !!d.querySelector('.bsd-batch-lock'),
    };
  });
  console.log('开窗:', JSON.stringify(st, null, 2));

  await sleep(1200);
  console.log('勾选下层后:', JSON.stringify(await page.evaluate(() => {
    const d = [...document.querySelectorAll('.el-dialog')].find((el) => el.getBoundingClientRect().height > 0 && /分批送料/.test((el.querySelector('.el-dialog__title') || {}).textContent || ''));
    if (!d) return { found: false };
    const inp = d.querySelector('.bsd-batch-inp input');
    const printed = d.querySelector('.bsd-printed');
    return {
      batchValue: inp ? inp.value : null,
      batchDisabled: inp ? inp.disabled : null,
      hasLockTip: !!d.querySelector('.bsd-batch-lock'),
      checkedInPrinted: printed ? printed.querySelectorAll('tbody .el-checkbox.is-checked').length : 0,
    };
  }), null, 2));

  try {
    const w = await page.cdp('Browser.getWindowForTarget', {});
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } });
    await sleep(300);
    await page.screenshot({ path: `${SHOT}/round-09-free-batch.png` });
    console.log('shot ok');
  } catch (e) { console.log('shot skip: ' + e.message.split('\n')[0]); }
}
