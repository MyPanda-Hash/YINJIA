const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = task.page('p2');
await page.goto("http://127.0.0.1:8090/#/panelx/list/RD_SPEC_DOC?docNo=SD-2026-10-0009", { timeout: 30000 });
await page.waitForTimeout(4500);
const vals = await page.evaluate(() => {
  const out = {};
  for (const label of ['产品编号','产品名称','产品类别','客户编码','客户（项目）名称']) {
    const td = [...document.querySelectorAll('td')].find((t) => (t.textContent || '').trim() === label);
    const cell = td && td.nextElementSibling;
    const input = cell && cell.querySelector('input, textarea');
    out[label] = input ? input.value : (cell ? (cell.innerText || '').replace(/\s+/g, ' ').trim() : null);
  }
  return out;
});
console.log(JSON.stringify({ hash: await page.url(), vals }, null, 2));
console.log(await page.screenshot({ path: 'C:/Users/vigna/ego/prodinfo-name-spec-carry-20261210/round-16-8090-spec.png' }));
