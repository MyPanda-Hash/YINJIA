const task = await useTaskSpace('merge-unified-batch-20261217');
const page = task.page('p1');
const clicked = await page.evaluate(() => {
  const item = [...document.querySelectorAll('.ctx-item')].find((x) => (x.textContent || '').trim() === '合单生单');
  if (!item) return false;
  item.click();
  return true;
});
console.log('clicked', clicked);
await page.waitForTimeout(2500);
const out = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('选择采购订单') || (d.textContent || '').includes('合单生单'));
  const rows = [...document.querySelectorAll('.el-dialog table tbody tr')].slice(0, 15).map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim());
  return {
    dialogs: [...document.querySelectorAll('.el-dialog')].map((d) => (d.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200)),
    rows,
    checks: [...document.querySelectorAll('.el-dialog .el-checkbox')].length,
    checked: [...document.querySelectorAll('.el-dialog .el-checkbox.is-checked')].length,
  };
});
console.log(JSON.stringify(out, null, 2));
