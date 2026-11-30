const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');
const fs = await import('node:fs/promises');

const JOB = { tag: 'srv-YJ-XWR-031', doc: 'YJ-20261111-03', material: 'YJ-XWR-031' };

await page.goto(BASE + '/#/panelx/list/PU_ORDER', { timeout: 60000 });
await page.waitForTimeout(900);
await page.reload({ timeout: 90000 });
await page.waitForTimeout(9000);

// 选单据
await page.evaluate((no) => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    s.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const box = [...document.querySelectorAll('input')].filter(vis).find((i) => (i.placeholder || '').includes('模糊搜索'));
  setVal(box, no);
  const find = [...document.querySelectorAll('*')].filter((e) => vis(e) && (e.innerText || '').trim() === '查找' && e.children.length === 0)[0];
  find.click();
}, JOB.doc);
await page.waitForTimeout(3500);
await page.evaluate((no) => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const row = [...document.querySelectorAll('tr')].filter((el) => vis(el) && (el.innerText || '').includes(no))[0];
  row.click();
}, JOB.doc);
await page.waitForTimeout(4500);

// 打印 ▾ → 打印材料码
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

// 只勾目标行 + 按列头定位输入框填 本次打印数量 / 每箱数量
const filled = await page.evaluate((mat) => {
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
  if (!d) return { ok: false, why: 'no dialog' };
  // 列头索引
  const headRow = [...d.querySelectorAll('thead tr')].pop();
  const heads = [...headRow.querySelectorAll('th')].map((th) => (th.innerText || '').replace(/\s+/g, '').trim());
  const iQty = heads.findIndex((h) => h.includes('本次打印数量'));
  const iBox = heads.findIndex((h) => h.includes('每箱数量'));
  const iCode = heads.findIndex((h) => h.includes('物料编码'));
  if (iQty < 0 || iBox < 0) return { ok: false, heads };
  const rows = [...d.querySelectorAll('tbody tr')];
  let target = null;
  for (const tr of rows) {
    const cells = [...tr.children];
    const isTarget = (cells[iCode] && (cells[iCode].innerText || '').includes(mat));
    const cb = tr.querySelector('input[type="checkbox"]');
    if (isTarget) target = { tr, cells };
    if (!isTarget && cb && cb.checked) cb.click();
    if (isTarget && cb && !cb.checked) cb.click();
  }
  if (!target) return { ok: false, why: 'no target row', heads };
  const qtyEl = target.cells[iQty].querySelector('input');
  const boxEl = target.cells[iBox].querySelector('input');
  if (qtyEl) setVal(qtyEl, '300');
  if (boxEl) setVal(boxEl, '100');
  return { ok: true, heads: { iQty, iBox, iCode }, qtyNow: qtyEl && qtyEl.value, boxNow: boxEl && boxEl.value };
}, JOB.material);
console.log('fill: ' + JSON.stringify(filled));
await page.waitForTimeout(2500);

const state = await page.evaluate(() => {
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
  const cells = [...d.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((c) => (c.querySelector('input') ? c.querySelector('input').value : (c.innerText || '').trim())));
  const t = (d.innerText || '').replace(/\s+/g, ' ');
  return { cells, tail: t.slice(-260) };
});
console.log('state: ' + JSON.stringify(state));
await page.screenshot({ path: outDir + '/dlg-' + JOB.tag + '-v2.png' });

const clicked = await page.evaluate(() => {
  window.print = () => {};
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
  const btn = d && [...d.querySelectorAll('button')].find((b) => (b.innerText || '').includes('确定并打印'));
  if (!btn) return false;
  btn.click();
  return true;
});
await page.waitForTimeout(6500);

const layer = await page.evaluate(() => {
  const host = document.getElementById('yj-print-host');
  if (!host) {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
    return { found: false, dialogText: d ? (d.innerText || '').replace(/\s+/g, ' ').slice(-300) : null, msgs: [...document.querySelectorAll('.el-message, .el-alert')].map((m) => (m.innerText || '').trim()) };
  }
  host.style.cssText = 'position:fixed!important;left:0!important;top:0!important;opacity:1!important;width:auto!important;z-index:2147483000!important;background:#fff!important;padding:10px';
  return { found: true, text: (host.innerText || '').replace(/\s+/g, ' ').slice(0, 220) };
});
console.log('layer: ' + JSON.stringify(layer));
await page.waitForTimeout(1500);
await page.screenshot({ path: outDir + '/labels-' + JOB.tag + '.png' });
try {
  const pdf = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
  if (pdf && pdf.data) await fs.writeFile(outDir + '/labels-' + JOB.tag + '.pdf', Buffer.from(pdf.data, 'base64'));
  console.log('pdf saved');
} catch (e) { console.log('pdf fail: ' + e.message); }
