const outDir = 'C:/Users/Lenovo/ego/mobile-test-bom-20261130';
const BASE = 'http://36.140.66.163:8090';
const task = await taskSpace('mobile-test-bom-20261130');
const page = task.page('p1');
const fs = await import('node:fs/promises');

const JOBS = [
  { tag: 'srv-YJ-XWR-031', doc: 'YJ-20261111-03', material: 'YJ-XWR-031' },
  { tag: 'srv-YJ-XH-002', doc: 'YJ-20261123-04', material: 'YJ-XH-002' },
  { tag: 'srv-YJ-ZX-003', doc: 'YJ-20250613-01', material: 'YJ-ZX-003' },
];

async function fresh() {
  await page.goto(BASE + '/#/panelx/list/PU_ORDER', { timeout: 60000 });
  await page.waitForTimeout(900);
  await page.reload({ timeout: 90000 });
  await page.waitForTimeout(9000);
}

async function pickDoc(docNo) {
  const r = await page.evaluate((no) => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      s.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const box = [...document.querySelectorAll('input')].filter(vis).find((i) => (i.placeholder || '').includes('模糊搜索'));
    if (!box) return { ok: false, why: 'no search box' };
    setVal(box, no);
    const find = [...document.querySelectorAll('*')].filter((e) => vis(e) && (e.innerText || '').trim() === '查找' && e.children.length === 0)[0];
    if (!find) return { ok: false, why: 'no 查找' };
    find.click();
    return { ok: true };
  }, docNo);
  if (!r.ok) return r;
  await page.waitForTimeout(3500);
  const picked = await page.evaluate((no) => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const row = [...document.querySelectorAll('tr')].filter((el) => vis(el) && (el.innerText || '').includes(no))[0];
    if (!row) return { ok: false };
    row.click();
    return { ok: true };
  }, docNo);
  await page.waitForTimeout(4500);
  const loaded = await page.evaluate((no) => [...document.querySelectorAll('input')].map((i) => i.value).includes(no), docNo);
  return { ok: true, picked, loaded };
}

async function openDialog() {
  const caret = await page.evaluate(() => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const m = [...document.querySelectorAll('.tb-main')].filter(vis).find((el) => (el.innerText || '').trim().startsWith('打印'));
    const c = m && m.closest('.tb-group') && m.closest('.tb-group').querySelector('.tb-caret');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  });
  if (!caret) return { ok: false, why: 'no caret' };
  await page.mouse.click(caret.x, caret.y, { label: '打开打印下拉' });
  await page.waitForTimeout(1600);
  const item = await page.evaluate(() => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const el = [...document.querySelectorAll('*')].filter((e) => vis(e) && (e.textContent || '').trim() === '打印材料码' && e.children.length === 0)[0];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  });
  if (!item) return { ok: false, why: 'no menu item' };
  await page.mouse.click(item.x, item.y, { label: '点打印材料码' });
  await page.waitForTimeout(5000);
  return { ok: true };
}

const out = [];
for (const job of JOBS) {
  await fresh();
  const pick = await pickDoc(job.doc);
  if (!pick.loaded) { console.log(job.tag + ' FAIL pick ' + JSON.stringify(pick)); out.push({ job: job.tag, pick }); continue; }
  const dlg = await openDialog();
  if (!dlg.ok) { console.log(job.tag + ' FAIL dialog ' + JSON.stringify(dlg)); out.push({ job: job.tag, dlg }); continue; }

  const fill = await page.evaluate((j) => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      s.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
    if (!d) return { ok: false, why: 'no dialog' };
    const rows = [...d.querySelectorAll('tbody tr')];
    let target = null;
    for (const tr of rows) {
      const isTarget = (tr.innerText || '').includes(j.material);
      const cb = tr.querySelector('input[type="checkbox"]');
      if (isTarget) target = tr;
      if (!isTarget && cb && cb.checked) cb.click();
      if (isTarget && cb && !cb.checked) cb.click();
    }
    if (!target) return { ok: false, why: 'target row missing', rows: rows.map((r) => (r.innerText || '').replace(/\s+/g, ' ').slice(0, 50)) };
    const inputs = [...target.querySelectorAll('input.el-input__inner')];
    const qty = inputs.find((i) => /^\d+(\.\d+)?$/.test(i.value || ''));
    const box = inputs.find((i) => i.placeholder === '必填');
    if (qty) setVal(qty, '300');
    if (box) setVal(box, '100');
    return { ok: true, qty: qty && qty.value, box: box && box.value };
  }, job);
  await page.waitForTimeout(1600);
  const sel = await page.evaluate(() => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
    const t = d ? (d.innerText || '').replace(/\s+/g, ' ') : '';
    const m = t.match(/已选\s*(\d+)\s*行[^。]*?本次合计:\s*([\d.]+)/);
    return m ? m[0] : t.slice(0, 200);
  });
  await page.screenshot({ path: outDir + '/dlg-' + job.tag + '.png' });

  const clicked = await page.evaluate(() => {
    window.print = () => {};
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const d = [...document.querySelectorAll('.el-dialog')].filter(vis).find((x) => (x.innerText || '').includes('材料码'));
    const btn = d && [...d.querySelectorAll('button')].find((b) => (b.innerText || '').includes('确定并打印'));
    if (!btn) return false;
    btn.click();
    return true;
  });
  await page.waitForTimeout(6000);

  const layer = await page.evaluate(() => {
    const host = document.getElementById('yj-print-host');
    if (!host) return { found: false, msgs: [...document.querySelectorAll('.el-message')].map((m) => (m.innerText || '').trim()) };
    host.style.cssText = 'position:fixed!important;left:0!important;top:0!important;opacity:1!important;'
      + 'width:auto!important;z-index:2147483000!important;background:#fff!important;padding:10px;overflow:auto';
    return { found: true, text: (host.innerText || '').replace(/\s+/g, ' ').slice(0, 300) };
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: outDir + '/labels-' + job.tag + '.png' });
  try {
    const pdf = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
    if (pdf && pdf.data) await fs.writeFile(outDir + '/labels-' + job.tag + '.pdf', Buffer.from(pdf.data, 'base64'));
  } catch (e) { console.log('pdf fail: ' + e.message); }
  console.log(job.tag + ' -> ' + JSON.stringify({ fill, sel, clicked, layer }));
  out.push({ job: job.tag, fill, sel, clicked, layer });
}
console.log('DONE ' + JSON.stringify(out.map((o) => o.job)));
