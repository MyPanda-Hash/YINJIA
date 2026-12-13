const task = await taskSpace("prodinfo-layout-20261210");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8090/#/panelx/list/RD_PROD_INFO?docNo=PI-2026-10-0022", { timeout: 30000 });
await page.waitForTimeout(4000);
const vals = await page.evaluate(() => {
  const out = {};
  for (const label of ['产品编号','产品名称','客户名称','客户料号','产品管控等级','产品功能类别','产品形态','应用场景']) {
    const td = [...document.querySelectorAll('td.rs-label')].find((t) => (t.textContent || '').trim() === label);
    const cell = td && td.nextElementSibling;
    const input = cell && cell.querySelector('input, textarea');
    out[label] = input ? input.value : (cell ? (cell.innerText || '').replace(/\s+/g, ' ').trim() : null);
  }
  return { hash: location.hash, vals: out };
});
console.log(JSON.stringify(vals, null, 2));
console.log(await page.screenshot({ path: 'C:/Users/vigna/ego/prodinfo-layout-20261210/round-02-filled.png' }));
