const task = await useTaskSpace('merge-unified-batch-20261217');
const page = task.page('p1');
const out = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('选择采购订单'));
  if (!dlg) return { ok: false };
  return {
    inputs: [...dlg.querySelectorAll('input')].map((i) => ({ type: i.type, placeholder: i.placeholder, value: i.value, cls: String(i.className || '') })),
    buttons: [...dlg.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
  };
});
console.log(JSON.stringify(out, null, 2));
