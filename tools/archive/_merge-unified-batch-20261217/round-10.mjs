const task = await useTaskSpace('merge-unified-batch-20261217');
const page = task.page('p1');
const res = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('选择采购订单'));
  if (!dlg) return { ok: false, step: 'no select dialog' };
  const want = ['YJ-20261121-08', 'YJ-20261026-01'];
  let picked = 0;
  for (const tr of [...dlg.querySelectorAll('table tbody tr')]) {
    const cells = [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim());
    if (want.includes(cells[2] || '')) {
      const cb = tr.querySelector('.el-checkbox');
      if (cb) { cb.click(); picked++; }
    }
  }
  return { ok: true, picked };
});
console.log('pick', JSON.stringify(res));
await page.waitForTimeout(500);
const state = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('选择采购订单'));
  return {
    checked: [...dlg.querySelectorAll('.el-checkbox.is-checked')].length,
    buttons: [...dlg.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
    selectedText: (dlg.textContent || '').replace(/\s+/g, ' ').trim().match(/已选[^取]*/)?.[0] || '',
  };
});
console.log('state', JSON.stringify(state));
const clicked = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('选择采购订单'));
  const btn = [...dlg.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '加入合单');
  if (!btn) return false;
  btn.click();
  return true;
});
console.log('joinClicked', clicked);
await page.waitForTimeout(2500);
const gen = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('合单生单'));
  if (!dlg) return { ok: false, dialogs: [...document.querySelectorAll('.el-dialog')].map((d) => (d.textContent || '').slice(0, 80)) };
  const bar = dlg.querySelector('.gl-bar');
  const docs = [...dlg.querySelectorAll('.gl-doc-head')].map((h) => ({
    text: (h.textContent || '').replace(/\s+/g, ' ').trim(),
    inputs: [...h.querySelectorAll('input')].map((i) => ({ placeholder: i.placeholder, value: i.value, disabled: i.disabled })),
  }));
  return {
    ok: true,
    title: (dlg.querySelector('.el-dialog__title')?.textContent || '').trim(),
    bar: (bar?.textContent || '').replace(/\s+/g, ' ').trim(),
    barInputs: [...(bar?.querySelectorAll('input') || [])].map((i) => ({ placeholder: i.placeholder, value: i.value, disabled: i.disabled })),
    docs,
  };
});
console.log(JSON.stringify(gen, null, 2));
