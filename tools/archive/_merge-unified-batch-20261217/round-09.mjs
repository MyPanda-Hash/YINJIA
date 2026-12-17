const task = await useTaskSpace('merge-unified-batch-20261217');
const page = task.page('p1');
const input = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('选择采购订单'));
  const el = [...dlg.querySelectorAll('input')].find((i) => i.placeholder === '供应商');
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(el, '深圳市深龙印刷有限公司');
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  const btn = [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询');
  btn.click();
  return true;
});
console.log('searched', input);
await page.waitForTimeout(2000);
const out = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('选择采购订单'));
  const rows = [...dlg.querySelectorAll('table tbody tr')].map((tr) => ({
    text: (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
    cells: [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim()),
    checkbox: !!tr.querySelector('.el-checkbox'),
    checked: !!tr.querySelector('.el-checkbox.is-checked'),
    rowspan: [...tr.querySelectorAll('td')].map((td) => td.getAttribute('rowspan')),
  }));
  const docs = rows.filter((r) => /^\d+$/.test(r.cells[0] || '') && /^YJ-|^PA-/.test(r.cells[1] || '')).map((r) => r.cells.slice(0, 5));
  return { rows: rows.slice(0, 8), docs, bodyTail: (dlg.textContent || '').replace(/\s+/g, ' ').trim().slice(-200) };
});
console.log(JSON.stringify(out, null, 2));
