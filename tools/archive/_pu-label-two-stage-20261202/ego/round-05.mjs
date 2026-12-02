// round-05: 刷新让面板回到列表态,再看工具栏/行
const task = await taskSpace(22);
const page = task.page('p1');
const sleep = (ms) => page.waitForTimeout(ms);

await page.reload({ timeout: 60000 });
await sleep(6000);

console.log(JSON.stringify(await page.evaluate(() => {
  const vis = (el) => !!el && el.getBoundingClientRect().height > 0;
  const tables = [...document.querySelectorAll('.el-table')].filter(vis).map((t, i) => ({
    i,
    h: Math.round(t.getBoundingClientRect().height),
    head: [...t.querySelectorAll('thead th')].map((th) => (th.textContent || '').trim()).filter(Boolean).slice(0, 8),
    rows: t.querySelectorAll('tbody tr').length,
    first: (t.querySelector('tbody tr') || {}).innerText ? t.querySelector('tbody tr').innerText.replace(/\s+/g, ' ').slice(0, 160) : '',
  }));
  const btns = [...document.querySelectorAll('button')].filter(vis)
    .map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 40);
  return { hash: location.hash, tables, btns };
}), null, 2));
