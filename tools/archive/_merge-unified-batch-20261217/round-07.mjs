const task = await useTaskSpace('merge-unified-batch-20261217');
const page = task.page('p1');
const out = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('选择采购订单'));
  if (!dlg) return { ok: false };
  const rows = [...dlg.querySelectorAll('table tbody tr')].map((tr) => {
    const cells = [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim());
    return cells;
  });
  const docCells = rows.filter((c) => c.length >= 7 && /^YJ-/.test(c[1] || '')).map((c) => ({ no: c[1], date: c[2], supplier: c[3], rows: c[4] }));
  const counts = {};
  for (const d of docCells) counts[d.supplier] = (counts[d.supplier] || 0) + 1;
  return {
    ok: true,
    totalRows: rows.length,
    docs: docCells,
    supplierCounts: counts,
    pager: (dlg.querySelector('.el-pagination')?.textContent || '').replace(/\s+/g, ' ').trim(),
  };
});
console.log(JSON.stringify(out, null, 2));
