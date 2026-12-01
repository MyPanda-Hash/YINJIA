const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');

// 三个采购件(组装/混料 BOM 里用到的),材料码打印记录都已存在 ⇒ 走「重打」出同样的标签
const JOBS = [
  { order: 'YJ-20261111-03', material: 'YJ-XWR-031', tag: 'YJ-XWR-031' }, // 组装:白色无纺布80g
  { order: 'YJ-20250613-01', material: 'YJ-ZX-003', tag: 'YJ-ZX-003' },   // 混料:M2-D胶粉
  { order: 'YJ-20261123-04', material: 'YJ-XH-002', tag: 'YJ-XH-002' },   // 混料:鑫恒酸洗(80-250)
];

for (const job of JOBS) {
  await page.goto(BASE + '/#/panelx/list/PU_ORDER', { timeout: 60000 });
  await page.waitForTimeout(1200);
  await page.reload({ timeout: 90000 });
  await page.waitForTimeout(9000);

  await page.evaluate((no) => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      s.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const box = [...document.querySelectorAll('input')].filter(vis).find((i) => (i.placeholder || '').includes('模糊搜索'));
    if (box) setVal(box, no);
    const find = [...document.querySelectorAll('*')].filter((e) => vis(e) && (e.innerText || '').trim() === '查找' && e.children.length === 0)[0];
    if (find) find.click();
  }, job.order);
  await page.waitForTimeout(3500);
  await page.evaluate((no) => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const row = [...document.querySelectorAll('tr')].filter((el) => vis(el) && (el.innerText || '').includes(no))[0];
    if (row) row.click();
  }, job.order);
  await page.waitForTimeout(4500);

  const caret = await page.evaluate(() => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const m = [...document.querySelectorAll('.tb-main')].filter(vis).find((el) => (el.innerText || '').trim().startsWith('打印'));
    const c = m && m.closest('.tb-group') && m.closest('.tb-group').querySelector('.tb-caret');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  });
  if (!caret) { console.log(job.tag + ' 没有打印下拉'); continue; }
  await page.mouse.click(caret.x, caret.y, { label: '打开打印下拉' });
  await page.waitForTimeout(1600);
  const item = await page.evaluate(() => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const el = [...document.querySelectorAll('*')].filter((e) => vis(e) && (e.textContent || '').trim() === '打印材料码' && e.children.length === 0)[0];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  });
  if (!item) { console.log(job.tag + ' 没有打印材料码菜单'); continue; }
  await page.mouse.click(item.x, item.y, { label: '点打印材料码' });
  await page.waitForTimeout(5000);

  const opened = await page.evaluate(() => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
    if (!d) return { ok: false };
    window.print = () => {};
    const head = [...d.querySelectorAll('.el-collapse-item__header, .el-collapse-item__title')].filter(vis)
      .find((h) => (h.innerText || '').includes('已打印记录'));
    if (head) head.click();
    return { ok: true };
  });
  await page.waitForTimeout(2500);

  const replayed = await page.evaluate(() => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
    if (!d) return { ok: false, why: 'no dialog' };
    const rep = [...d.querySelectorAll('button')].filter(vis).find((b) => (b.innerText || '').replace(/\s+/g, '') === '重打');
    if (!rep) return { ok: false, why: 'no 重打 button' };
    window.print = () => {};
    rep.click();
    return { ok: true };
  });
  await page.waitForTimeout(6000);

  const layer = await page.evaluate(() => {
    const host = document.getElementById('yj-print-host');
    if (!host) return { found: false };
    // 只留打印层(把页面上其它东西藏掉),标签就干净地摆在白底上
    document.querySelectorAll('body > *').forEach((el) => {
      if (el.id !== 'yj-print-host') el.style.visibility = 'hidden';
    });
    host.style.cssText = 'position:fixed!important;left:0!important;top:0!important;opacity:1!important;'
      + 'width:auto!important;z-index:2147483000!important;background:#fff!important;padding:14px;'
      + 'display:flex!important;gap:12px';
    return { found: true, text: (host.innerText || '').replace(/\s+/g, ' ').slice(0, 150) };
  });
  console.log(job.tag + ' -> opened=' + JSON.stringify(opened) + ' replayed=' + JSON.stringify(replayed) + ' layer=' + JSON.stringify(layer));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: outDir + '/mat-' + job.tag + '.png' });
}
