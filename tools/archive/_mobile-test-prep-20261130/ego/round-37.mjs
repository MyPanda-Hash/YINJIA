const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');
const fs = await import('node:fs/promises');

const JOB = { tag: 'srv-YJ-XWR-031', doc: 'YJ-20261111-03', material: 'YJ-XWR-031' };

// 关掉弹窗重开,保证状态干净
await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
  const x = d && d.querySelector('.el-dialog__headerbtn');
  if (x) x.click();
});
await page.waitForTimeout(1500);

const caret = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const m = [...document.querySelectorAll('.tb-main')].filter(vis).find((el) => (el.innerText || '').trim().startsWith('打印'));
  const c = m && m.closest('.tb-group') && m.closest('.tb-group').querySelector('.tb-caret');
  const r = c.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
});
await page.mouse.click(caret.x, caret.y, { label: '打开打印下拉' });
await page.waitForTimeout(1600);
const item = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const el = [...document.querySelectorAll('*')].filter((e) => vis(e) && (e.textContent || '').trim() === '打印材料码' && e.children.length === 0)[0];
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
});
await page.mouse.click(item.x, item.y, { label: '点打印材料码' });
await page.waitForTimeout(5000);

// 主表行 = 带「必填」输入框的行;非目标行点可视勾选框取消
const step1 = await page.evaluate((mat) => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
  if (!d) return { ok: false, why: 'no dialog' };
  const rows = [...d.querySelectorAll('tbody tr')].filter((tr) => tr.querySelector('input[placeholder="必填"]'));
  let targetSeen = false;
  for (const tr of rows) {
    const isTarget = (tr.innerText || '').includes(mat);
    if (isTarget) targetSeen = true;
    const cb = tr.querySelector('input[type="checkbox"]');
    const box = tr.querySelector('.el-checkbox__inner');
    if (!isTarget && cb && cb.checked) { (box || cb).click(); }
  }
  return { ok: true, rowCount: rows.length, targetSeen };
}, JOB.material);
console.log('step1: ' + JSON.stringify(step1));
await page.waitForTimeout(2000);

const step2 = await page.evaluate((mat) => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    el.focus && el.focus();
    s.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  };
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
  const rows = [...d.querySelectorAll('tbody tr')].filter((tr) => tr.querySelector('input[placeholder="必填"]'));
  const tr = rows.find((r) => (r.innerText || '').includes(mat));
  if (!tr) return { ok: false, why: 'no target', rowTexts: rows.map((r) => (r.innerText || '').replace(/\s+/g, ' ').slice(0, 40)) };
  const boxEl = tr.querySelector('input[placeholder="必填"]');
  const cells = [...tr.children];
  const iBox = cells.findIndex((c) => c.contains(boxEl));
  const qtyCell = cells[iBox - 1];
  const qtyEl = qtyCell && qtyCell.querySelector('input');
  if (qtyEl) setVal(qtyEl, '300');
  if (boxEl) setVal(boxEl, '100');
  const cb = tr.querySelector('input[type="checkbox"]');
  return { ok: true, iBox, qty: qtyEl && qtyEl.value, box: boxEl && boxEl.value, checked: cb && cb.checked };
}, JOB.material);
console.log('step2: ' + JSON.stringify(step2));
await page.waitForTimeout(2500);

const state = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
  const t = (d.innerText || '').replace(/\s+/g, ' ');
  const m = t.match(/已选\s*(\d+)\s*行[^。]*?本次合计:\s*([\d.]+)/);
  return m ? m[0] : t.slice(-200);
});
console.log('state: ' + state);
await page.screenshot({ path: outDir + '/dlg-' + JOB.tag + '-v4.png' });

const clicked = await page.evaluate(() => {
  window.print = () => {};
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
  const btn = d && [...d.querySelectorAll('button')].find((b) => (b.innerText || '').includes('确定并打印'));
  if (!btn) return false;
  btn.click();
  return true;
});
await page.waitForTimeout(7000);

const layer = await page.evaluate(() => {
  const host = document.getElementById('yj-print-host');
  if (!host) {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
    return { found: false, tail: d ? (d.innerText || '').replace(/\s+/g, ' ').slice(-240) : null };
  }
  host.style.cssText = 'position:fixed!important;left:0!important;top:0!important;opacity:1!important;width:auto!important;z-index:2147483000!important;background:#fff!important;padding:10px';
  return { found: true, text: (host.innerText || '').replace(/\s+/g, ' ').slice(0, 200) };
});
console.log('layer: ' + JSON.stringify(layer));
await page.waitForTimeout(1500);
await page.screenshot({ path: outDir + '/labels-' + JOB.tag + '.png' });
try {
  const pdf = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
  if (pdf && pdf.data) await fs.writeFile(outDir + '/labels-' + JOB.tag + '.pdf', Buffer.from(pdf.data, 'base64'));
  console.log('pdf ok');
} catch (e) { console.log('pdf fail: ' + e.message); }
